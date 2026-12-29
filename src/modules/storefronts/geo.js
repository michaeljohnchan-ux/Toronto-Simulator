// Real geometry of the frontages near the camera: pilasters, stall risers, mullions, cornices, awnings, sign lamps, patios. Pure functions, runs in the worker.
import { design, layout, hash, F, T } from './types.js';
export const GLASS = .17;                              // the glazing plane stands this far in front of the building wall
export const PROUD = .12;                              // fronts are moved out this much so the building renderer's own ledges (0.26 m) stay behind the glass
const lin = (v) => { v /= 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }, rgb = (h) => { const n = parseInt(h.slice(1), 16); return [lin(n >> 16) * 255, lin(n >> 8 & 255) * 255, lin(n & 255) * 255]; }, mul = (c, k) => c.map(v => Math.min(255, v * k));
export const M = { PAINT: 0, WOOD: 1, BRICK: 2, STONE: 3, TILE: 4, STRIPE: 5, FABRIC: 6, METAL: 7 };
class Buf {
  constructor() { this.p = []; this.n = []; this.c = []; this.u = []; this.i = []; }
  frame(x, y, z, nx, nz) { this.f = [x, y, z, nx, nz]; }
  v(x, y, z, a, b, c, col, m, u, v) { const [ox, oy, oz, nx, nz] = this.f; this.p.push(ox + nz * x + nx * z, oy + y, oz - nx * x + nz * z); this.n.push((nz * a + nx * c) * 127, b * 127, (-nx * a + nz * c) * 127, 0); this.c.push(col[0], col[1], col[2], m); this.u.push(u, v); return this.p.length / 3 - 1; }
  quad(P, col, m) { const [a, b, , d] = P, U = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], V = [d[0] - a[0], d[1] - a[1], d[2] - a[2]]; let n = [U[1] * V[2] - U[2] * V[1], U[2] * V[0] - U[0] * V[2], U[0] * V[1] - U[1] * V[0]]; const l = Math.hypot(...n) || 1, w = Math.hypot(...U), h = Math.hypot(...V), uv = [[0, 0], [w, 0], [w, h], [0, h]], q = P.map((p, i) => this.v(p[0], p[1], p[2], n[0] / l, n[1] / l, n[2] / l, col, m, uv[i][0] + a[0], uv[i][1] + a[1])); this.i.push(q[0], q[1], q[2], q[0], q[2], q[3]); }
  box(x0, x1, y0, y1, z0, z1, col, m = 0, bottom = true) { if (x1 - x0 < .005 || y1 - y0 < .005) return; if (z0 === 0) z0 = -PROUD; this.quad([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], col, m); this.quad([[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], col, m); this.quad([[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], col, m); this.quad([[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], col, m); if (bottom) this.quad([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], col, m); }
}
const AW = [['#7a1f22', '#efe8da'], ['#1f4a33', '#efe8da'], ['#1f2f55', '#f2eee4'], ['#222426', '#d9d4c8'], ['#c9992f', '#f5efe0'], ['#8a3b1e', '#f0e3cc']];
function awning(b, s, d, l) {
  const r = (k) => hash(s.seed, k), c = AW[r(60) * AW.length | 0], stripe = r(61) < .45, col = rgb(d.style === 2 || r(62) < .5 ? c[0] : d.bg), m = stripe ? M.STRIPE : M.FABRIC, y1 = l.fb + .06, p = Math.min(1.35, s.walk * .4, .95 + r(63) * .4) + .2, y0 = y1 - .55 - r(64) * .25, x0 = -l.W / 2 + .06, x1 = l.W / 2 - .06, v = .2, z0 = .3;
  if (y0 - v < 2.02) return; b.quad([[x0, y0, p], [x1, y0, p], [x1, y1, z0], [x0, y1, z0]], col, m); b.quad([[x0, y0 - v, p], [x1, y0 - v, p], [x1, y0, p], [x0, y0, p]], col, m); b.quad([[x0, y0 - .012, p], [x0, y1 - .012, z0], [x1, y1 - .012, z0], [x1, y0 - .012, p]], mul(col, .7), M.FABRIC);
  for (const [x, o] of [[x0, 1], [x1, 0]]) { const q = [[x, y0, z0], [x, y0, p], [x, y1, z0], [x, y1, z0]]; b.quad(o ? q : [q[1], q[0], q[3], q[3]], mul(col, .9), M.FABRIC); b.box(x - .012, x + .012, y0 - .02, y0 + .005, z0, p, [90, 90, 90], M.METAL); }
}
function chair(b, x, z, rot, col) { const c = Math.cos(rot), s = Math.sin(rot), t = (px, pz) => [x + px * c - pz * s, z + px * s + pz * c], w = .2, e = (a0, a1, y0, y1, c0, c1) => { const [xa, za] = t(a0, c0), [xb, zb] = t(a1, c1); b.box(Math.min(xa, xb), Math.max(xa, xb), y0, y1, Math.min(za, zb), Math.max(za, zb), col, M.METAL); };
  e(-w, w, .43, .46, -w, w); e(-w, w, .6, .85, w - .03, w); e(-w, -w + .03, .43, .6, w - .03, w); e(w - .03, w, .43, .6, w - .03, w); for (const q of [-w, w - .03]) for (const k of [-w, w - .03]) e(q, q + .03, 0, .43, k, k + .03); }
/** where the patio of a unit stands: [width, from, to] in front of it, on the kerb lane or the pavement; null = none */
export function patioAt(s, l, summer) { const curb = !!(s.flags & F.CURB); if (!summer || !curb && !(s.flags & F.PATIO && s.walk > 2.6)) return null; const z0 = curb ? s.walk + .35 : Math.max(1.2, s.walk - 2.7), z1 = curb ? z0 + 2.1 : Math.max(z0 + 1.3, s.walk - .7); return z1 - z0 < 1.2 ? null : [Math.max(3.4, l.W - .4), z0, z1, curb]; }
/** what you bump into at a unit: its front (glass, sills and pilasters stand proud of the building's wall) and its patio. s in world metres */
export function frontSolids(s, l, summer) {
  const Q = (x, z) => [s.x + s.nz * x + s.nx * z, s.z - s.nx * x + s.nz * z], box = (w, a, b) => [Q(-w / 2, a), Q(w / 2, a), Q(w / 2, b), Q(-w / 2, b)], out = [{ poly: box(l.W, -.7, .32), y0: s.y - 1.5, y1: s.y + l.top, front: s }]; const p = patioAt(s, l, summer); if (p) out.push({ poly: box(p[0] + .04, p[1], p[2] + .02), y0: s.y - .8, y1: s.y + (p[3] ? 1.2 : .95), noTop: true }); return out;
}
function patio(b, s, d, l, curb) {
  const r = (k) => hash(s.seed, k), [W, z0, z1] = patioAt(s, l, true); const metal = [22, 22, 24], wood = [120, 78, 44], um = rgb(['#b3151d', '#1f4a33', '#e9e2d0', '#1f2f55', '#d9a62f'][r(70) * 5 | 0]), ch = r(71) < .5 ? metal : [150, 60, 30]; let yb = 0;
  if (curb) { b.box(-W / 2, W / 2, -.1, .14, z0, z1, wood, M.WOOD); yb = .14; b.box(-W / 2, W / 2, .14, .95, z1 - .3, z1, mul(wood, .8), M.WOOD); for (let i = 0; i < W / .4; i++) b.box(-W / 2 + .06 + i * .4, -W / 2 + .36 + i * .4, .95, 1.2 + .2 * r(80 + i), z1 - .27, z1 - .03, [22, 52 + 20 * r(90 + i), 16], M.FABRIC); }
  else for (let x = -W / 2; x <= W / 2 + .01; x += W / Math.max(1, Math.round(W / 1.6))) b.box(x - .02, x + .02, 0, .95, z1 - .02, z1 + .02, metal, M.METAL);
  if (!curb) { b.box(-W / 2, W / 2, .9, .94, z1 - .02, z1 + .02, metal, M.METAL); b.box(-W / 2, W / 2, .2, .23, z1 - .012, z1 + .012, metal, M.METAL); for (const x of [-W / 2, W / 2]) b.box(x - .02, x + .02, .9, .94, z0, z1, metal, M.METAL); for (let i = 0; i < W / .13; i++) b.box(-W / 2 + i * .13, -W / 2 + i * .13 + .012, .2, .9, z1 - .006, z1 + .006, metal, M.METAL, false); }
  const f = b.f, n = Math.max(1, Math.round(W / 1.9)), zc = (z0 + z1 - (curb ? .3 : 0)) / 2; b.f = [f[0], f[1] + yb, f[2], f[3], f[4]];
  for (let i = 0; i < n; i++) { const x = -W / 2 + W * (i + .5) / n; b.box(x - .33, x + .33, .72, .75, zc - .33, zc + .33, r(100 + i) < .5 ? [150, 110, 70] : [60, 60, 62], M.WOOD); b.box(x - .03, x + .03, 0, .72, zc - .03, zc + .03, metal, M.METAL); b.box(x - .2, x + .2, 0, .03, zc - .2, zc + .2, metal, M.METAL); chair(b, x - .58, zc, Math.PI / 2, ch); chair(b, x + .58, zc, -Math.PI / 2, ch);
    if (r(72) < .7 && i % 2 === 0) { const R = 1.25, yt = 2.75, ye = 2.3; b.box(x - .02, x + .02, .75, yt, zc - .02, zc + .02, [190, 190, 185], M.METAL, false); for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4, e = a + Math.PI / 4, P = [x + Math.cos(a) * R, ye, zc + Math.sin(a) * R], Q = [x + Math.cos(e) * R, ye, zc + Math.sin(e) * R]; b.quad([Q, P, [x, yt, zc], [x, yt, zc]], um, M.FABRIC); b.quad([[Q[0], ye - .14, Q[2]], [P[0], ye - .14, P[2]], P, Q], um, M.FABRIC); } } }
  b.f = f;
}
export function build(slots, summer) {
  const b = new Buf();
  for (const s of slots) {
    const d = design(s), l = layout(s, d), W = l.W, h2 = W / 2, paint = rgb(d.paint), base = rgb(d.base), G = GLASS, pm = d.front === 1 ? M.WOOD : d.front === 4 ? (d.chain ? M.PAINT : M.STONE) : d.front === 2 ? (hash(s.seed, 10) < .34 ? M.BRICK : M.TILE) : M.METAL, pc = d.front === 2 ? base : paint; b.frame(s.x, s.y, s.z, s.nx, s.nz);
    for (const [a, e] of [[-h2, -h2 + l.pw], [h2 - l.pw, h2]]) { b.box(a, e, -.6, l.fb, 0, .32, pc, pm); if (d.front === 1) { b.box(a - .01, e + .02, -.6, .32, 0, .36, mul(paint, .8), M.WOOD); b.box(a - .01, e + .02, l.fb - .2, l.fb, 0, .38, paint, M.WOOD); } }
    b.box(-h2, h2, l.fb, l.top - l.cor, 0, .3, d.style === 1 || d.style === 5 || d.style === 4 ? rgb(d.bg) : paint, d.front === 1 ? M.WOOD : M.PAINT);
    if (d.front === 1) { b.box(-h2, h2, l.top - l.cor, l.top - .08, 0, .42, paint, M.WOOD); b.box(-h2, h2, l.top - .08, l.top, 0, .52, mul(paint, 1.1), M.WOOD); for (let x = -h2 + .1; x < h2 - .1; x += .42) b.box(x, x + .09, l.top - l.cor - .1, l.top - .08, .3, .48, paint, M.WOOD); } else b.box(-h2, h2, l.top - l.cor, l.top, 0, .38, d.front === 2 ? [150, 146, 138] : mul(paint, .9), M.METAL);
    if (l.side) { const x = l.side < 0 ? l.x0 : l.x1; b.box(x - .08, x + .08, -.6, l.fb, 0, .3, pc, pm); }
    const dl = l.dx - l.dw / 2, dr = l.dx + l.dw / 2, has = l.dx < 90, fc = d.front === 1 ? paint : d.front === 3 ? [8, 8, 9] : d.front === 2 ? [118, 120, 122] : paint, fm = d.front === 1 ? M.WOOD : M.METAL, zb = (x0, x1) => { if (x1 - x0 < .05) return; b.box(x0, x1, -.6, l.stall, 0, G + .07, d.front === 1 ? paint : base, d.front === 1 ? M.WOOD : d.front === 2 ? pm : M.STONE); b.box(x0, x1, l.stall, l.stall + .05, 0, G + .1, d.front === 2 ? [150, 150, 148] : fc, fm); if (d.front === 1) { const n = Math.max(1, Math.round((x1 - x0) / .9)), w = (x1 - x0) / n; for (let i = 0; i < n; i++) b.box(x0 + i * w + .1, x0 + (i + 1) * w - .1, .1, l.stall - .1, G, G + .095, mul(paint, 1.12), M.WOOD); } };
    if (has) { zb(l.x0, dl); zb(dr, l.x1); b.box(dl, dr, -.6, .02, 0, G + .12, [110, 108, 104], M.STONE); } else zb(l.x0, l.x1);
    const mu = (x, w = .055) => b.box(x - w / 2, x + w / 2, l.stall, l.fb, G - .02, G + .045, fc, fm, false); for (let i = 1; i < l.panes; i++) { const x = l.x0 + (l.x1 - l.x0) * i / l.panes; if (!has || Math.abs(x - l.dx) > l.dw / 2 + .2) mu(x); } mu(l.x0 + .03); mu(l.x1 - .03);
    if (has) for (const x of [dl, dr]) b.box(x - .035, x + .035, 0, l.fb, G - .02, G + .05, fc, fm, false);
    if (l.transom) b.box(l.x0, l.x1, l.transom - .035, l.transom + .035, G - .02, G + .05, fc, fm); b.box(l.x0, l.x1, l.fb - .06, l.fb, G - .02, G + .05, fc, fm);
    if (d.front === 3) for (let y = l.stall + .62; y < l.fb - .3; y += .62) { if (has) { b.box(l.x0, dl, y - .014, y + .014, G - .01, G + .03, fc, fm); b.box(dr, l.x1, y - .014, y + .014, G - .01, G + .03, fc, fm); } }
    if (d.shutter) b.box(l.x0, l.x1, l.fb - .3, l.fb, G, G + .24, [96, 97, 98], M.METAL);
    const aw = d.awning && !(s.flags & F.SIDE && hash(s.seed, 65) < .4); if (aw) awning(b, s, d, l);
    if (d.style === 2 && !aw) { const n = Math.max(2, Math.round(W / 1.7)); for (let i = 0; i < n; i++) { const x = -h2 + W * (i + .5) / n, y = l.top - l.cor + .02; b.box(x - .012, x + .012, y, y + .2, .3, .33, [10, 10, 10], M.METAL); b.box(x - .012, x + .012, y + .18, y + .205, .3, .85, [10, 10, 10], M.METAL); b.box(x - .09, x + .09, y + .03, y + .15, .78, .96, [10, 10, 10], M.METAL); } }
    const pa = patioAt(s, l, summer); if (pa) patio(b, s, d, l, pa[3]);
  }
  const n = b.p.length / 3; return { position: new Float32Array(b.p), normal: new Int8Array(b.n), color: new Uint8Array(b.c.map(Math.round)), uv: new Float32Array(b.u), index: n > 65535 ? new Uint32Array(b.i) : new Uint16Array(b.i) };
}
