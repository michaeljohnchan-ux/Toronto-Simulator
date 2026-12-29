// Geometry kit for the rooms: one merged vertex stream (see material.js for what the bytes mean) and the furniture made with it. Runs in the worker.
// Frame: x right for someone looking in from the street, y up from the floor, z towards the street (the room is z < 0).
import { cell, colourOf } from './atlas.js';
export const rng = (seed) => { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const rgb = (c) => Array.isArray(c) ? c : typeof c === 'string' ? (c = parseInt(c.slice(1), 16), [c >> 16, c >> 8 & 255, c & 255]) : [c >> 16, c >> 8 & 255, c & 255];
export const ID = { ATLAS: 0, PAINT: 1, PLANKS: 2, WOOD: 3, CHECK: 4, BRICK: 5, SUBWAY: 6, PENNY: 7, CONCRETE: 8, ACOUSTIC: 9, TIN: 10, BEAD: 11, CLOTH: 12, METAL: 13, SLAT: 14, CARPET: 15, VINYL: 16, CRUST: 17, CHEESE: 18, MARBLE: 19, LEATHER: 20, PEG: 21, LEAF: 22 };
/** material: colour, pattern id, gloss 0..1, emission 0..1 */
export const mat = (c, id = 1, g = .12, e = 0) => ({ c: rgb(c), id, g, e });
export const tint = (m, k) => ({ ...m, c: m.c.map(v => Math.max(0, Math.min(255, v * k))) });
const A = (name, c = 0xffffff, g = .1, e = 0) => ({ c: rgb(c), id: 0, g, e, cell: cell(name) });
export { A as art };

export class Kit {
  constructor(seed) { this.p = []; this.n = []; this.u = []; this.c = []; this.x = []; this.i = []; this.gl = { p: [], n: [], c: [], i: [] }; this.solids = []; this.lamps = []; this.figs = []; this.T = [0, 0, 0, 1, 0]; this.R = rng(seed); this.sh = 1; }
  at(x, y, z, rot, fn) { const t = this.T, [ox, oy, oz, c, s] = t, a = Math.cos(rot || 0), b = Math.sin(rot || 0); this.T = [ox + x * c + z * s, oy + y, oz - x * s + z * c, c * a - s * b, s * a + c * b]; fn(); this.T = t; }
  shade(k, fn) { const s = this.sh; this.sh = s * k; fn(); this.sh = s; }
  P(p) { const [ox, oy, oz, c, s] = this.T; return [ox + p[0] * c + p[2] * s, oy + p[1], oz - p[0] * s + p[2] * c]; }
  N(n) { const [, , , c, s] = this.T; return [n[0] * c + n[2] * s, n[1], -n[0] * s + n[2] * c]; }
  v(p, n, u, v, m, k = 1) { const q = this.P(p), w = this.N(n); this.p.push(q[0], q[1], q[2]); this.n.push(w[0] * 127, w[1] * 127, w[2] * 127, 0); this.u.push(u, v); const s = this.sh * k; this.c.push(m.c[0] * s, m.c[1] * s, m.c[2] * s, 255); this.x.push(m.id, m.g * 255, m.e * 255, 0); return this.p.length / 3 - 1; }
  /** a,b,c,d counter-clockwise seen from the front, a = bottom left. uv: metric from the edges, or the material's atlas cell (sub = part of it) */
  quad(a, b, c, d, m, o = {}) {
    const U = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], V = [d[0] - a[0], d[1] - a[1], d[2] - a[2]]; let n = o.n || [U[1] * V[2] - U[2] * V[1], U[2] * V[0] - U[0] * V[2], U[0] * V[1] - U[1] * V[0]]; const l = Math.hypot(...n) || 1; n = n.map(q => q / l);
    let uv; if (m.cell) { let [x0, y0, x1, y1] = m.cell; if (o.sub) { const [p, q, r, s] = o.sub, w = x1 - x0, h = y1 - y0; [x0, y0, x1, y1] = [x0 + w * p, y0 + h * q, x0 + w * r, y0 + h * s]; } uv = [[x0, y1], [x1, y1], [x1, y0], [x0, y0]]; } else { const w = Math.hypot(...U), h = Math.hypot(...V), ou = o.u || 0, ov = o.v || 0; uv = [[ou, ov], [ou + w, ov], [ou + w, ov + h], [ou, ov + h]]; }
    const k = o.k || [1, 1, 1, 1], q = [a, b, c, d].map((p, i) => this.v(p, n, uv[i][0], uv[i][1], m, k[i])); this.i.push(q[0], q[1], q[2], q[0], q[2], q[3]);
  }
  tri(a, b, c, m) { this.quad(a, b, c, c, m); this.i.length -= 3; }
  /** faces: F +z, B -z, R +x, L -x, T, D. o.F/o.T.. give another material, o.no lists faces to leave out */
  box(x0, x1, y0, y1, z0, z1, m, o = {}) {
    const no = o.no || 'D', s = o.sub ? { sub: o.sub } : {};
    if (!no.includes('F')) this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], o.F || m, { ...s, u: x0, v: y0 }); if (!no.includes('B')) this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], o.B || m, { v: y0 });
    if (!no.includes('R')) this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], o.R || m, { v: y0 }); if (!no.includes('L')) this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], o.L || m, { v: y0 });
    if (!no.includes('T')) this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], o.T || m, { u: x0 }); if (!no.includes('D')) this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], o.D || m);
  }
  solid(x0, x1, z0, z1, y1 = 1, y0 = -.5) { this.solids.push({ poly: [[x0, z0], [x1, z0], [x1, z1], [x0, z1]].map(([x, z]) => { const q = this.P([x, 0, z]); return [q[0], q[2]]; }), y0: y0 + this.T[1], y1: y1 + this.T[1] }); }
  /** surface of revolution: prof [[r, y], ...] bottom to top */
  lathe(x, z, prof, seg, m, o = {}) {
    const W = o.arc || Math.PI * 2, a0 = o.a0 || 0, b = []; for (let j = 0; j < prof.length; j++) { const [r, y] = prof[j], q = prof[Math.min(j + 1, prof.length - 1)], p = prof[Math.max(j - 1, 0)], dr = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dr, dy) || 1; for (let i = 0; i <= seg; i++) { const a = a0 + i / seg * W, c = Math.cos(a), s = Math.sin(a); let U = i / seg * W * Math.max(r, .05), V = y; if (m.cell) { U = m.cell[0] + (m.cell[2] - m.cell[0]) * (i / seg * (o.rep || 1) % 1.0001); V = m.cell[3] + (m.cell[1] - m.cell[3]) * j / (prof.length - 1); } b.push(this.v([x + c * r, y, z + s * r], [c * dy / l, -dr / l, s * dy / l], U, V, m, o.k?.[j] ?? 1)); } }
    for (let j = 0; j < prof.length - 1; j++) for (let i = 0; i < seg; i++) { const q = j * (seg + 1) + i; this.i.push(b[q], b[q + 1], b[q + seg + 2], b[q], b[q + seg + 2], b[q + seg + 1]); }
  }
  disc(x, y, z, r, seg, m, up = 1) { const n = [0, up, 0], c = m.cell, U = (a, b) => c ? [(c[0] + c[2]) / 2 + a * (c[2] - c[0]) / 2, (c[1] + c[3]) / 2 + b * (c[3] - c[1]) / 2] : [a * r, b * r], o = this.v([x, y, z], n, ...U(0, 0), m), b = []; for (let i = 0; i < seg; i++) { const a = i / seg * 6.28319; b.push(this.v([x + Math.cos(a) * r, y, z + Math.sin(a) * r], n, ...U(Math.cos(a), Math.sin(a)), m)); } for (let i = 0; i < seg; i++) this.i.push(o, b[i], b[(i + 1) % seg]); }
  cyl(x, y0, y1, z, r, seg, m, o = {}) { this.lathe(x, z, [[o.r0 ?? r, y0], [r, y1]], seg, m, o); if (o.cap !== false) this.disc(x, y1, z, r, seg, o.top || m); }
  /** square bar between two points */
  rod(a, b, r, m) { const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d) || 1, w = d.map(q => q / l), h = Math.abs(w[1]) > .9 ? [1, 0, 0] : [0, 1, 0]; let u = [w[1] * h[2] - w[2] * h[1], w[2] * h[0] - w[0] * h[2], w[0] * h[1] - w[1] * h[0]]; const k = Math.hypot(...u); u = u.map(q => q / k * r); const v = [w[1] * u[2] - w[2] * u[1], w[2] * u[0] - w[0] * u[2], w[0] * u[1] - w[1] * u[0]], c = [[1, 1], [-1, 1], [-1, -1], [1, -1]], at = (p, [i, j]) => [p[0] + u[0] * i + v[0] * j, p[1] + u[1] * i + v[1] * j, p[2] + u[2] * i + v[2] * j];
    for (let q = 0; q < 4; q++) { const e = c[q], f = c[(q + 1) % 4]; this.quad(at(a, e), at(b, e), at(b, f), at(a, f), m, { n: [u[0] * (e[0] + f[0]) + v[0] * (e[1] + f[1]), u[1] * (e[0] + f[0]) + v[1] * (e[1] + f[1]), u[2] * (e[0] + f[0]) + v[2] * (e[1] + f[1])] }); } }
  blob(x, y, z, rx, ry, rz, m, seg = 8, rows = 4, half = false) { const b = []; for (let j = 0; j <= rows; j++) { const t = half ? j / rows * Math.PI / 2 : (j / rows - .5) * Math.PI, cy = Math.sin(t), cr = Math.cos(t); for (let i = 0; i <= seg; i++) { const a = i / seg * 6.28319, c = Math.cos(a) * cr, s = Math.sin(a) * cr, n = [c / rx, cy / ry, s / rz], l = Math.hypot(...n); b.push(this.v([x + c * rx, y + cy * ry, z + s * rz], n.map(q => q / l), a * rx, t * ry, m, .72 + .28 * (cy + 1) / 2)); } } for (let j = 0; j < rows; j++) for (let i = 0; i < seg; i++) { const q = j * (seg + 1) + i; this.i.push(b[q], b[q + 1], b[q + seg + 2], b[q], b[q + seg + 2], b[q + seg + 1]); } }
  /** clear pane; c = tint, alpha */
  pane(a, b, c, d, t = [200, 225, 220, 30]) { const U = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], V = [d[0] - a[0], d[1] - a[1], d[2] - a[2]], n = [U[1] * V[2] - U[2] * V[1], U[2] * V[0] - U[0] * V[2], U[0] * V[1] - U[1] * V[0]], l = Math.hypot(...n) || 1, G = this.gl, w = this.N(n.map(q => q / l * 127)), o = G.p.length / 3; for (const p of [a, b, c, d]) { G.p.push(...this.P(p)); G.n.push(w[0], w[1], w[2], 0); G.c.push(...t); } G.i.push(o, o + 1, o + 2, o, o + 2, o + 3); }
  fig(kind, x, z, rot, y = 0, solid = true) { const q = this.P([x, y, z]), [, , , c, s] = this.T; this.figs.push({ kind, x: q[0], y: q[1], z: q[2], rot: (rot || 0) + Math.atan2(s, c) }); if (solid) this.solid(x - .2, x + .2, z - .2, z + .2, 1.7); }
  lamp(x, y, z, c, w) { const q = this.P([x, y, z]); this.lamps.push([...q, ...c.map(v => v * w)]); }
}

// ---- materials used all over
export const M = {
  steel: mat(0xb9bcbf, 13, .5), dark: mat(0x1b1c1e, 1, .35), black: mat(0x0e0e10, 1, .4), chrome: mat(0xd7dadc, 13, .9), white: mat(0xefeeea, 1, .2), wood: mat(0x8a5a34, 3, .3), oak: mat(0xb98a55, 3, .25), walnut: mat(0x4a2e1c, 3, .4), pine: mat(0xcaa06a, 3, .2), card: mat(0xb08a5c, 1, .05), brass: mat(0xb48a3c, 13, .8), cream: mat(0xe9e0cc, 1, .15), glow: mat(0xfff1d6, 1, 0, 1), cool: mat(0xf4f8ff, 1, 0, 1), paper: mat(0xf0ece0, 1, .05), leaf: mat(0x3f6b34, 22, .15), terra: mat(0xa65a3a, 1, .1),
};
const pick = (R, a) => a[Math.min(a.length - 1, R() * a.length | 0)];

// ---- goods
/** a packaged thing: k = product face 0..63 */
export function pack(b, x, y, z, w, h, d, k, no = 'DB') { const c = mat(colourOf('prod', k), 1, .3); b.box(x, x + w, y, y + h, z - d, z, tint(c, .8), { F: { ...A('prod' + k), g: .25 }, no }); }
export function bottle(b, x, y, z, r, h, c, k = 0, seg = 7) { const m = mat(c, 1, .85); if (seg < 6) { b.lathe(x, z, [[r, y], [r, y + h * .58], [r * .38, y + h * .8], [r * .38, y + h]], seg, m); b.lathe(x, z, [[r * 1.03, y + h * .18], [r * 1.03, y + h * .5]], seg, A('label' + k % 16, 0xffffff, .3), { rep: 2 }); return; } b.lathe(x, z, [[r * .92, y], [r, y + h * .04], [r, y + h * .58], [r * .4, y + h * .78], [r * .36, y + h * .93], [r * .42, y + h * .935], [r * .42, y + h]], seg, m); b.lathe(x, z, [[r * 1.02, y + h * .18], [r * 1.02, y + h * .5]], seg, A('label' + k % 16, 0xffffff, .3), { rep: 2 }); }
export function can(b, x, y, z, r, h, k = 0, seg = 8) { b.lathe(x, z, [[r, y + .004], [r, y + h - .006]], seg, A('label' + k % 16, 0xffffff, .5), { rep: 2 }); b.disc(x, y + h - .004, z, r * .95, seg, M.chrome); }
/** fills a shelf of width w with facings of packets, bottles, cans. kinds: string of p(acket) b(ottle) c(an) g(ap) */
export function goods(b, x0, x1, y, z, depth, hm, kinds = 'ppppc', size = 1) {
  const R = b.R; let x = x0 + .015; while (x < x1 - .05) { const t = kinds[R() * kinds.length | 0], n = 1 + (R() * 4 | 0), k = R() * 64 | 0;
    if (t === 'g') { x += .06 + R() * .1; continue; }
    if (t === 'c') { const r = .033, h = Math.min(hm - .02, .1 + R() * .06); for (let i = 0; i < n && x + r * 2 < x1; i++, x += r * 2 + .006) can(b, x + r, y, z - r - .01 - R() * .02, r, h, k, 6); continue; }
    if (t === 'b') { const r = .034 + R() * .012, h = Math.min(hm - .02, .2 + R() * .1), c = pick(R, [0x5a2a12, 0x1f5a2a, 0xe8e0c8, 0xc98a1e, 0xa8c8d8, 0xb3151d, 0xf0a030, 0x2a5aa0]); for (let i = 0; i < n + 1 && x + r * 2 < x1; i++, x += r * 2 + .008) bottle(b, x + r, y, z - r - .01, r, h, c, k, 5); continue; }
    const w = (.075 + R() * .13) * size, h = Math.min(hm - .015, (.12 + R() * .17) * size); for (let i = 0; i < n && x + w < x1; i++, x += w + .004) { if (R() < .04) continue; const o = R() * .025 + (R() < .1 ? .08 : 0); pack(b, x, y, z - o, w, h, Math.max(.05, depth - o - .02), k, o > .05 ? 'DB' : i && i < n - 1 ? 'DBLR' : i ? 'DBL' : n > 1 ? 'DBR' : 'DB'); } x += .012; }
}
export function books(b, x0, x1, y, z, hm, dense = 1) {
  const R = b.R; let x = x0 + .01; while (x < x1 - .025) { if (R() > .985 * dense) { x += .05 + R() * .12; continue; } const w = .014 + R() * R() * .04, h = Math.min(hm - .012, .17 + R() * .095), d = .02 + R() * .02, c = pick(R, [0xffffff, 0xe8d9b0, 0x9c2f2a, 0x24486e, 0x2f5d44, 0x1d1d20, 0xd9a02e, 0x7a4a7c, 0xc9562b, 0xe9e4da, 0x5a7f94, 0x3b2a22, 0xb8b0a0, 0x0f6f78]), s = A('spine' + (R() * 24 | 0), c, .25);
    b.box(x, x + w, y, y + h, z - d - .14, z - d, tint(mat(c, 1, .1), .55), { F: s, T: tint(M.paper, .75), no: 'DBL' }); x += w + .0015; }
}
/** flat stack of books or folded clothes */
export function stack(b, x, y, z, w, d, n, m, th = .03) { for (let i = 0; i < n; i++) { const o = (b.R() - .5) * .02, t = th * (.8 + b.R() * .5); const q = typeof m === 'function' ? m(i) : m; b.box(x + o, x + w + o, y, y + t - .003, z - d, z + o, q.side || q, { T: q.top || q }); y += t; } return y; }

// ---- fittings
/** wall shelving along local +x, front at z=0, back against z=-d */
export function shelving(b, w, h, n, d, m, fill, o = {}) {
  const t = .022, y0 = o.base ?? .12, hs = (h - y0) / n; b.box(0, w, 0, h, -d, -d + .015, tint(m, o.back ?? .55), { no: 'DBLRT' }); const bays = Math.max(1, Math.round(w / (o.bay || 1))); b.box(0, w, 0, y0, -d, -.03, tint(m, .5), { no: 'DBT' });
  for (let i = 0; i <= bays; i++) { const x = w * i / bays; b.box(x - t / 2, x + t / 2, 0, h + .02, -d, 0, m, { no: 'DB' }); }
  for (let j = 0; j <= n; j++) { const y = y0 + hs * j; if (j === n && o.open) break; b.box(0, w, y - t, y, -d, 0, m, { no: 'BLR', D: tint(m, .5) }); if (j === n) break; if (o.price) b.box(0, w, y - .035, y + .004, 0, .006, mat(o.price, 1, .3), { no: 'BDLR' }); b.shade(o.dark ?? (.62 + .3 * j / n), () => { for (let i = 0; i < bays; i++) fill?.(w * i / bays + t / 2, w * (i + 1) / bays - t / 2, y, -.02, hs - t, d - .03, j, i); }); }
  if (o.solid !== false) b.solid(0, w, -d, 0, h);
}
/** double-sided aisle unit: centred on z=0, length along x */
export function gondola(b, L, h, n, m, fill, o = {}) { const d = o.d || .42; for (const s of [0, Math.PI]) b.at(s ? L : 0, 0, s ? -d : d, s, () => shelving(b, L, h, n, d, m, fill, { ...o, solid: false })); b.box(-.03, 0, 0, h, -d, d, m, { no: 'DR' }); b.box(L, L + .03, 0, h, -d, d, m, { no: 'DL' }); b.solid(-.03, L + .03, -d, d, h);
  if (o.end) { const e = .24, f = o.endFill || fill; for (const q of o.end === 2 ? [0, 1] : [1]) b.at(q ? L + .03 + e : -.03 - e, 0, q ? d - .02 : -d + .02, q ? Math.PI / 2 : -Math.PI / 2, () => shelving(b, d * 2 - .04, h, n, e, m, f, { ...o, bay: 1 })); } }
export function till(b, x, y, z, rot = 0) { b.at(x, y, z, rot, () => { b.box(-.17, .17, 0, .1, -.2, .2, M.dark); b.box(-.03, .03, .1, .2, -.05, .03, M.dark); b.quad([-.17, .18, -.02], [.17, .18, -.02], [.17, .43, -.1], [-.17, .43, -.1], A('till', 0xffffff, .3, .55)); b.quad([.17, .18, -.045], [-.17, .18, -.045], [-.17, .43, -.125], [.17, .43, -.125], M.dark); b.box(.24, .33, 0, .05, .02, .18, M.black); b.quad([.25, .052, .16], [.32, .052, .16], [.32, .06, .06], [.25, .06, .06], mat(0x6a8a90, 1, .5, .3)); }); }
export function counter(b, x0, x1, z0, z1, h, body, top, o = {}) { b.box(x0, x1, .08, h - .04, z0, z1, body, { no: 'DT' }); b.box(x0 + .03, x1 - .03, 0, .08, z0 + .05, z1 - .05, M.black, { no: 'DT' }); b.box(x0 - .03, x1 + .03, h - .04, h, z0 - .03, z1 + .03, top, { no: '' }); if (o.solid !== false) b.solid(x0 - .03, x1 + .03, z0 - .03, z1 + .03, h); }
/** glass display case: base, glass front and top, lit. fill(x0,x1,y,z0,z1,level) */
export function showcase(b, w, d, h, body, fill, o = {}) {
  const hb = o.hb ?? .45, n = o.n ?? 2, top = o.top || M.steel; b.box(0, w, 0, hb, -d, 0, body, { no: 'DT' }); b.box(0, w, hb, hb + .02, -d + .02, -.02, M.white, { no: 'DB' }); b.box(0, w, h - .03, h, -d, o.slope ? -d * .55 : 0, top, { no: '' }); for (const x of [0, w - .02]) b.box(x, x + .02, hb, h, -d, -d + .03, top); b.box(0, w, hb, h, -d, -d + .01, tint(M.white, .7), { no: 'BDLRT' });
  b.box(.03, w - .03, h - .055, h - .03, -d + .1, -d + .18, o.cool ? M.cool : M.glow, { no: 'T' }); const zt = o.slope ? -d * .55 : 0; b.pane([0, hb, 0], [w, hb, 0], [w, h - .03, zt], [0, h - .03, zt]); b.pane([w, hb, 0], [w, hb, -d], [w, h - .03, -d], [w, h - .03, zt]); b.pane([0, hb, -d], [0, hb, 0], [0, h - .03, zt], [0, h - .03, -d]);
  for (let j = 0; j < n; j++) { const y = hb + .02 + (h - hb - .1) * j / n; if (j) { b.box(.02, w - .02, y - .012, y, -d + .03, -.06 - (o.slope ? d * .25 * j : 0), tint(M.white, .9), { no: 'BLR' }); } fill(.05, w - .05, y, -d + .06, -.05 - (o.slope ? d * .25 * j : 0), j); } b.solid(0, w, -d, 0, h);
}
/** upright glass-door fridges against a wall, front at z=0 */
export function fridge(b, doors, fill, o = {}) {
  const w = .68, d = .62, h = 2.05, W = w * doors, fr = o.frame || M.dark; b.box(-.03, W + .03, 0, .16, -d, 0, M.black, { no: 'DB' }); b.box(-.03, W + .03, h - .02, h + .28, -d, 0, o.head || M.white, { F: o.sign ? A(o.sign, 0xffffff, .2, .6) : M.cool, no: 'DB' }); b.box(-.03, W + .03, .16, h, -d, -d + .02, tint(M.white, .8), { no: 'BDLRT' }); for (const x of [-.03, W]) b.box(x, x + .03, .16, h, -d, 0, fr, { no: 'DTB' });
  for (let i = 0; i < doors; i++) { const x = i * w; b.box(x + .02, x + .045, .2, h - .05, -.07, -.05, M.cool, { no: 'DTB' }); for (let j = 0; j < 5; j++) { const y = .2 + j * .355; b.box(x + .01, x + w - .01, y - .012, y, -d + .02, -.09, M.steel, { no: 'BLRD' }); fill(b, x + .05, x + w - .03, y, -.11, .33, j, i); } b.box(x, x + .025, .16, h, -.05, .01, fr, { no: 'DTB' }); b.box(x + w - .025, x + w, .16, h, -.05, .01, fr, { no: 'DTB' }); b.box(x + .025, x + w - .025, .16, .2, -.05, .01, fr, { no: 'LRB' }); b.box(x + .025, x + w - .025, h - .06, h, -.05, .01, fr, { no: 'LRB' }); b.box(x + (i & 1 ? .05 : w - .07), x + (i & 1 ? .07 : w - .05), .85, 1.35, .01, .045, M.chrome); b.pane([x + .025, .2, 0], [x + w - .025, .2, 0], [x + w - .025, h - .06, 0], [x + .025, h - .06, 0]); }
  b.solid(-.03, W + .03, -d, .02, h + .25);
}
export const drinks = (b, x0, x1, y, z, hs, j) => { const R = b.R; if (j < 1) { for (let x = x0 + .06; x < x1 - .04; x += .125) bottle(b, x, y, z - .06, .052, .3, pick(R, [0x9fc4d8, 0xc98a1e, 0x5a2a12, 0xd0d8d8]), R() * 16 | 0, 7); } else if (j < 4) { let k = 0, c = 0, n = 0; for (let x = x0 + .04; x < x1 - .02; x += .074) { if (n-- <= 0) { k = R() * 16 | 0; c = pick(R, [0x5a2a12, 0xe07a1c, 0xb8d8e8, 0x3f8f4a, 0xd83a4a, 0xf0d040, 0x86b8d8, 0xffffff]); n = 1 + R() * 3 | 0; } bottle(b, x, y, z - .035, .032, .23, c, k, 5); } } else for (let x = x0 + .04; x < x1 - .02; x += .072) { const k = x * 5 | 0; can(b, x, y, z - .035, .033, .125, k + j, 6); can(b, x, y + .125, z - .035, .033, .125, k + j, 6); } };
export function table(b, x, z, r, m, o = {}) { b.at(x, 0, z, o.rot || 0, () => { const h = o.h || .74; if (o.square) { b.box(-r, r, h - .03, h, -r, r, m, { no: '' }); b.rod([0, .03, 0], [0, h - .03, 0], .03, M.black); b.box(-.22, .22, 0, .03, -.03, .03, M.black); b.box(-.03, .03, 0, .03, -.22, .22, M.black); } else { b.cyl(0, h - .03, h, 0, r, 18, m); b.disc(0, h - .03, 0, r, 18, tint(m, .5), -1); b.cyl(0, .02, h - .03, 0, .03, 8, M.black, { cap: false }); b.lathe(0, 0, [[.22, 0], [.2, .02], [.05, .04]], 14, M.black); } b.solid(-r * .9, r * .9, -r * .9, r * .9, h); }); }
export function chair(b, x, z, rot, m, o = {}) {
  b.at(x, 0, z, rot, () => { const s = .2, y = .45; if (o.bent) { b.cyl(0, y - .025, y, 0, s, 12, m); for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) b.rod([i * .17, 0, j * .17], [i * .13, y - .02, j * .13], .012, m); const P = []; for (let i = 0; i <= 8; i++) { const a = i / 8 * Math.PI; P.push([-Math.cos(a) * .18, y + Math.sin(a) ** .6 * .43, -.17 - Math.sin(a) * .05]); } for (let i = 0; i < 8; i++) b.rod(P[i], P[i + 1], .012, m); for (const q of [-.06, .06]) b.rod([q, y, -.17], [q * 1.1, y + .41, -.215], .008, m); }
    else { b.box(-s, s, y - .03, y, -s, s, o.seat || m); for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) b.rod([i * .18, 0, j * .18], [i * .17, j < 0 ? .85 : y - .02, j * (j < 0 ? .2 : .17)], .014, m); b.box(-.18, .18, .66, .86, -.215, -.195, m, { no: '' }); b.box(-.18, .18, .54, .58, -.21, -.195, m, { no: 'D' }); } if (o.solid) b.solid(-.2, .2, -.2, .2, .5); });
}
export function stool(b, x, z, h, m, seat) { for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + .785; b.rod([x + Math.cos(a) * .2, 0, z + Math.sin(a) * .2], [x + Math.cos(a) * .12, h - .03, z + Math.sin(a) * .12], .012, m); } b.lathe(x, z, [[.165, h * .34], [.165, h * .34 + .02]], 10, m); b.cyl(x, h - .05, h, z, .17, 12, seat || m); }
export function pendant(b, x, y, z, H, m, r = .16, o = {}) { b.rod([x, y + .15, z], [x, H, z], .005, M.black); b.lathe(x, z, o.globe ? [[.02, y - r], [r * .8, y - r * .6], [r, y], [r * .8, y + r * .6], [.03, y + r]] : [[r, y - .02], [r * .85, y + .05], [r * .3, y + .15], [.02, y + .17]], 14, m); if (!o.globe) { b.lathe(x, z, [[r * .97, y - .015], [r * .3, y + .13]], 12, mat(0xffe2b0, 1, 0, .5)); b.blob(x, y + .02, z, .035, .045, .035, M.glow, 8, 5); } b.lamp(x, y - .05, z, o.c || [1, .87, .7], o.w ?? 1); }
export function troffer(b, x, y, z, w, l, o = {}) { b.box(x - w / 2, x + w / 2, y - .02, y, z - l / 2, z + l / 2, o.m || M.cool, { no: 'T' }); b.box(x - w / 2 - .03, x + w / 2 + .03, y - .012, y, z - l / 2 - .03, z + l / 2 + .03, M.white, { no: 'T', D: M.white }); if (o.w !== 0) b.lamp(x, y - .06, z, o.c || [.95, 1, 1], o.w ?? 1); }
export function spot(b, x, y, z, tx, tz) { b.rod([x, y, z], [x, y - .06, z], .008, M.black); b.rod([x, y - .06, z], [x + tx * .12, y - .16, z + tz * .12], .035, M.black); b.disc(x + tx * .125, y - .2, z + tz * .125, .03, 8, M.glow, -1); }
export function frame(b, x, y, z, w, h, cell, rot = 0, fr = M.dark) { b.at(x, y, z, rot, () => { b.box(-w / 2 - .025, w / 2 + .025, -h / 2 - .025, h / 2 + .025, 0, .022, fr, { no: 'B' }); b.quad([-w / 2, -h / 2, .024], [w / 2, -h / 2, .024], [w / 2, h / 2, .024], [-w / 2, h / 2, .024], A(cell, 0xffffff, .35)); }); }
/** flat printed board on a wall */
export function board(b, x, y, z, w, h, cell, rot = 0, e = 0, o = {}) { b.at(x, y, z, rot, () => { b.box(-w / 2, w / 2, -h / 2, h / 2, 0, o.t ?? .03, o.m || M.dark, { no: 'B', F: A(cell, 0xffffff, .15, e) }); }); }
export function plant(b, x, z, h = 1.2, pot = M.terra, y = 0) { const R = b.R; b.lathe(x, z, [[.11, y], [.15, y + .24], [.155, y + .26]], 12, pot); b.disc(x, y + .24, z, .14, 10, mat(0x2a1c12)); const n = 9; for (let i = 0; i < n; i++) { const a = i * 2.4 + R(), l = h * (.55 + R() * .45), out = .12 + R() * .2, p = [x + Math.cos(a) * out, y + .25 + l * .7, z + Math.sin(a) * out], q = [x + Math.cos(a) * out * 2, y + .25 + l * .72 - R() * .1, z + Math.sin(a) * out * 2], w = .06 + R() * .05, s = [-Math.sin(a) * w, 0, Math.cos(a) * w]; b.rod([x, y + .2, z], p, .006, M.leaf); const g = tint(M.leaf, .7 + R() * .7); b.quad([p[0] - s[0] * .4, p[1], p[2] - s[2] * .4], [p[0] + s[0] * .4, p[1], p[2] + s[2] * .4], [(p[0] + q[0]) / 2 + s[0], p[1] + .07, (p[2] + q[2]) / 2 + s[2]], [(p[0] + q[0]) / 2 - s[0], p[1] + .07, (p[2] + q[2]) / 2 - s[2]], g); b.quad([(p[0] + q[0]) / 2 - s[0], p[1] + .07, (p[2] + q[2]) / 2 - s[2]], [(p[0] + q[0]) / 2 + s[0], p[1] + .07, (p[2] + q[2]) / 2 + s[2]], q, q, g); } }
export function crate(b, x, y, z, w, d, h, m = M.pine) { for (const [a0, a1, c0, c1] of [[x, x + w, z - .012, z], [x, x + w, z - d, z - d + .012], [x, x + .012, z - d, z], [x + w - .012, x + w, z - d, z]]) for (let i = 0; i < 3; i++) b.box(a0, a1, y + i * h / 3, y + (i + .82) * h / 3, c0, c1, m, { no: '' }); b.box(x, x + w, y, y + .012, z - d, z, tint(m, .5)); }
/** clothes on a rail along x: garment planes face +-x */
export function rail(b, L, h, o = {}) {
  const R = b.R, m = o.m || M.steel; b.rod([0, h, 0], [L, h, 0], .013, m); if (o.legs !== false) { for (const x of [.02, L - .02]) { b.rod([x, 0.03, 0], [x, h, 0], .014, m); b.rod([x, .03, -.25], [x, .03, .25], .014, m); } b.solid(0, L, -.25, .25, h + .05); }
  for (let x = .07; x < L - .06; x += .035 + R() * .045) garment(b, x, h - .03, 0, R);
}
export const FABRIC = [0x7b2d2d, 0x2d3f63, 0xd9c79a, 0x3d5a40, 0xc9713a, 0x5a3a6a, 0x1e1f24, 0xe6e0d2, 0xb04a5a, 0x6f8fa8, 0x9a7a3c, 0x2a6a6e, 0xd8a8a0, 0x4a4f3a];
function garment(b, x, y, z, R) { const len = [.62, .7, .78, 1.0, 1.12][R() * 5 | 0], w = .2 + R() * .06, c = pick(R, FABRIC), m = R() < .45 ? A('fab' + (R() * 8 | 0), c, .05) : mat(c, 12, .05), t = .012 + R() * .012, k = .7 + R() * .35, tilt = (R() - .5) * .03, S = m.cell ? [0, 0, 1, Math.min(1, len)] : null;
  b.shade(k, () => { for (const s of [1, -1]) { const X = x + s * t, q = [[X + tilt, y - len, -w * 1.05], [X + tilt, y - len, w * 1.05], [X, y - .12, w * 1.08], [X, y - .12, -w * 1.08]], p = [[X, y - .12, -w * 1.08], [X, y - .12, w * 1.08], [x, y - .015, .05], [x, y - .015, -.05]], n = [s, 0, 0]; b.quad(...(s > 0 ? [q[1], q[0], q[3], q[2]] : q), m, { n, sub: S || undefined, k: [.55, .55, 1, 1] }); b.quad(...(s > 0 ? [p[1], p[0], p[3], p[2]] : p), m, { n: [s * .7, .7, 0], sub: [0, 0, 1, .15] }); }
    for (const s of [1, -1]) b.quad([x - t, y - len, s * w * 1.05], [x + t, y - len, s * w * 1.05], [x + t, y - .12, s * w * 1.08], [x - t, y - .12, s * w * 1.08], tint(mat(c, 12, .05), .85), { n: [0, 0, s], k: [.6, .6, 1, 1] }); }); b.rod([x, y - .015, 0], [x, y + .045, 0], .003, M.steel); }
/** bun, loaf, croissant and friends on a tray at y */
export function bakes(b, x0, x1, y, z0, z1, kind) {
  const R = b.R, K = { bun: [.045, .034, .045, [0xb8702a, 0xc98436, 0xa65f22], .55], pine: [.052, .036, .052, [0xe0a63c, 0xd99a34], .15], loaf: [.13, .055, .06, [0xa56428, 0x8f5420], .1], tart: [.038, .012, .038, [0xf0b83a], .8], crois: [.075, .035, .04, [0xb9762e, 0xc8883a], .4], cookie: [.045, .01, .045, [0xa87038, 0x7a4a22, 0xc89a58], .05], muffin: [.04, .035, .04, [0x8a5426, 0xc9964c, 0x5a3218], .1], white: [.05, .04, .05, [0xf0e8d8], .25] }[kind], [rx, ry, rz, C, g] = K;
  for (let x = x0 + rx; x < x1 - rx * .6; x += rx * 2.12) for (let z = z1 - rz; z > z0 + rz * .6; z -= rz * 2.15) { if (R() < .06) continue; const q = .92 + R() * .14, m = mat(pick(R, C), kind === 'tart' || kind === 'white' ? 1 : 17, g); b.shade(.9 + R() * .15, () => { if (kind === 'tart') { b.lathe(x, z, [[rx * .7, y], [rx, y + .02]], 9, mat(0xc08a48, 17, .05)); b.disc(x, y + .017, z, rx * .95, 9, m); } else b.blob(x + (R() - .5) * .008, y + ry * .1, z, rx * q, ry * (kind === 'bun' || kind === 'pine' ? 1.25 : 1.4), rz * q, m, 8, 3, true); }); }
}
export function tray(b, x0, x1, y, z0, z1, m = M.steel) { b.box(x0, x1, y, y + .008, z0, z1, m); b.box(x0, x1, y, y + .022, z1 - .006, z1, m); }
export function cup(b, x, y, z, m = M.white, h = .085, r = .04) { b.lathe(x, z, [[r * .7, y], [r, y + h]], 10, m); b.disc(x, y + h * .85, z, r * .93, 10, mat(0x3a2010, 1, .5)); }
export { pick };
