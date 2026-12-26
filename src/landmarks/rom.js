// Royal Ontario Museum. Crystal facets, wing footprints and roof heights come from the City of Toronto 3D Massing 2026 model (OGL - Toronto), checked against 1 m lidar.
import { Kit, stone, glass, cladding, lamp, frame, row, rect, inset, clip, area2, cross, dot, unit, sub, ngon } from './_midtown_kit.js';
const X = -690, Z = -2810, ANG = 0.3142, toW = frame(ANG, X, Z), W = (p) => p.map(([e, s]) => toW(e, s));
// Crystal vertices [x, height above lake, z] relative to X,Z; facets wind counter-clockwise seen from outside
const V = [[20.9, 75.9, -8.8], [33.2, 55.4, -19.9], [31.7, 46.9, -44.3], [12.6, 67.0, -54.7], [-20.3, 74.1, 57.3], [8.9, 68.8, 38.2], [5.1, 65.2, 14.6], [-11.2, 64.0, 0.6], [2.6, 56.8, -37.7], [8.7, 63.1, -31.5], [5.7, 60.1, -16.6], [9.2, 63.8, 1.6], [-14.5, 57.6, 1.4], [-31.3, 58.8, 58.4], [31.8, 44.4, -52.7], [10.0, 38.8, -29.2], [28.0, 38.8, -44.7], [-20.0, 71.1, -14.3], [-44.9, 49.2, -19.1], [-30.0, 46.0, -3.2], [7.0, 68.3, 12.6], [2.8, 64.6, -20.7], [-1.7, 62.1, -42.1], [-34.2, 38.8, -24.1], [-5.1, 38.8, -27.4], [8.9, 61.8, 38.2], [-18.3, 54.5, -20.3], [-34.1, 51.4, -19.6], [-39.5, 44.0, -21.5], [41.7, 72.4, 15.9], [27.2, 64.5, -14.5], [15.8, 70.7, -4.4], [7.1, 60.8, 26.6], [39.3, 60.8, 16.3], [36.0, 65.5, -10.5], [17.9, 61.3, 6.2], [11.6, 56.8, -45.4], [2.8, 38.8, -36.5], [-22.4, 38.8, -5.4], [-24.0, 47.7, -25.2], [30.2, 38.8, -43.3], [-19.9, 61.8, -0.3], [-16.8, 61.8, 9.3]];
const F = [[0, 1, 2, 3], [4, 5, 6, 7], [3, 8, 9, 10, 11, 0], [4, 12, 13], [16, 15, 3, 14], [17, 18, 19, 12], [20, 21, 17], [24, 23, 22], [4, 25, 13], [17, 26, 27, 28, 18], [29, 30, 31], [20, 32, 33], [22, 26, 21], [29, 1, 33], [7, 12, 4], [22, 23, 39, 26], [31, 35, 29], [26, 17, 21], [23, 18, 19], [20, 33, 35], [29, 35, 33], [2, 14, 3], [5, 25, 4], [5, 6, 32, 25], [36, 15, 37], [23, 19, 38], [30, 29, 34], [37, 24, 8], [37, 8, 36], [17, 7, 6], [34, 1, 29], [21, 20, 10], [22, 21, 9], [17, 6, 20], [22, 8, 24], [8, 3, 36], [1, 30, 31, 0], [17, 12, 7], [27, 26, 39], [11, 20, 35], [30, 34, 1], [35, 31, 11], [39, 28, 27], [39, 23, 28], [20, 11, 10], [8, 22, 9], [9, 21, 10], [14, 40, 2], [12, 41, 42], [20, 6, 32], [14, 16, 40]];
const SKIRT = [38, 23, 24, 37, 15, 16, 40];

function crystal(k) {
  F.forEach((f, fi) => {
    const p = f.map(i => V[i]); let n = [0, 0, 0]; p.forEach((a, i) => { const c = cross(a, p[(i + 1) % p.length]); n = n.map((v, j) => v + c[j]); }); const area = Math.hypot(...n) / 2; n = unit(n);
    const h = Math.abs(n[1]) > 0.985 ? [1, 0, 0] : unit(cross([0, 1, 0], n)), g = cross(n, h), a = (k.rnd() - 0.5) * 0.9, U = h.map((v, i) => v * Math.cos(a) + g[i] * Math.sin(a)), Vv = cross(n, U);
    const poly = p.map(q => { const d = sub(q, p[0]); return [dot(d, U), dot(d, Vv)]; }), holes = [], core = inset(poly, 0.75);
    if (core.length > 2 && area > 50) {
      let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9; for (const [u, v] of core) { u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
      const roof = n[1] > 0.86, m = roof ? (area > 250 ? 2 : 1) : area > 450 ? 5 : area > 200 ? 4 : area > 100 ? 2 : 1, tilt = (k.rnd() < 0.5 ? -1 : 1) * (0.35 + k.rnd() * 0.5), ct = Math.cos(tilt), st = Math.sin(tilt), cu = (u0 + u1) / 2, cv = (v0 + v1) / 2;
      const span = core.map(([u, v]) => -(u - cu) * st + (v - cv) * ct), s0 = Math.min(...span), s1 = Math.max(...span), pt = (r, s) => [cu + r * ct - s * st, cv + r * st + s * ct], edge = [];
      const add = (q) => { let c = clip(area2(q) < 0 ? q.slice().reverse() : q, core); c = c.filter((v, i) => { const w = c[(i + 1) % c.length]; return Math.hypot(v[0] - w[0], v[1] - w[1]) > 0.05; }); if (c.length > 2 && area2(c) > 2.5) holes.push({ pts: c, depth: 0.45, fill: 'cglass', rk: 'frame', metric: true, min: 6 }); };
      for (let j = 0; j < m; j++) { const c = s0 + (s1 - s0) * (j + 0.35 + k.rnd() * 0.3) / m, w = Math.min((s1 - s0) / m * 0.3, 0.7 + k.rnd() * 1.5), sk = (k.rnd() - 0.5) * Math.min(5, (s1 - s0) / m * 0.35), L = 70; const e = { lo: (r) => c - w * (1 + r * 0.008) + sk * r / 25, hi: (r) => c + w * (1 - r * 0.008) + sk * r / 25 }; edge.push(e); add([pt(-L, e.lo(-L)), pt(L, e.lo(L)), pt(L, e.hi(L)), pt(-L, e.hi(-L))]); }
      // shorter slashes crossing the cladding between the long ones: the shattered look
      if (!roof) for (let j = 0; j + 1 < edge.length; j++) for (let q = 0; q < 2; q++) { const r = (k.rnd() - 0.5) * (u1 - u0) * 0.75, w = 0.8 + k.rnd() * 1.6, lean = (k.rnd() - 0.5) * 9, lo = (t) => edge[j].hi(t) + 0.45, hi = (t) => edge[j + 1].lo(t) - 0.45; if (q && Math.abs(r - edge[j].last) < 9) continue; edge[j].last = r; if (hi(r) - lo(r) < 1) continue; add([pt(r - w, lo(r - w)), pt(r + w, lo(r + w)), pt(r + lean + w * 0.7, hi(r + lean + w * 0.7)), pt(r + lean - w * 0.7, hi(r + lean - w * 0.7))]); }
    }
    k.face('clad', p[0], U, Vv, poly, holes);
  });
  for (let i = 0; i + 1 < SKIRT.length; i++) { const a = V[SKIRT[i]], b = V[SKIRT[i + 1]]; k.wall('clad', [b[0], b[2]], [a[0], a[2]], 33, 38.85); k.wall('clad', [a[0], a[2]], [b[0], b[2]], 33, 38.85); }
}

function wings(k) {
  const lo = k.lod, G = 38.5;
  // ---- 1933 east wing: two arms and the entrance block facing Queen's Park
  const arm = (s0, s1, endN) => {
    const L = s1 - s0, n = Math.round((L - 3) / 7), open = [], sp = (L - 3) / n;
    for (let i = 0; i < n; i++) { const u = 1.5 + sp * (i + 0.5); open.push({ u, y: 45.6, w: 4.3, h: 7.3, arch: 'round', depth: 0.7, trim: { k: 'lime', w: 0.55, p: 0.14, inner: 0.25 }, sill: { k: 'lime', h: 0.35 }, mull: { k: 'lime', n: 3, w: 0.24, tr: [4.6] } });
      for (const d of [-1, 1]) open.push({ u: u + d * 1.15, y: 40.4, w: 1.45, h: 2.9, depth: 0.45, sill: { k: 'lime' }, mull: { k: 'bronze', n: 2, w: 0.07, tr: [1.9] } }); for (const d of [-1.35, 0, 1.35]) open.push({ u: u + d, y: 53.9, w: 0.85, h: 1.7, arch: 'round', depth: 0.35, seg: 6 }); }
    k.wall('stone', [56.9, s1], [56.9, s0], 33, 56.4, { open }); k.wall('stone', [36.8, s0], [36.8, s1], 33, 56.4, { open: lo ? [] : row(n, 1.5, L - 1.5, { y: 47, w: 2, h: 4, depth: 0.4 }) });
    const P = rect(36.8, s0, 56.9, s1); k.cap('roof', P, 56.4); k.prism('stone', rect(56.4, s0, 56.95, s1), 56.4, 57.5); k.prism('stone', rect(36.8, s0, 37.3, s1), 56.4, 57.5);
    k.band('lime', P, 44.5, 0.35, 0.16); k.band('lime', P, 53.1, 0.25, 0.12); k.band('lime', P, 57.4, 0.4, 0.35, 'roof'); k.dentils('lime', P, 56.7, 0.65, 0.35, 0.3, 0.45); k.band('lime', P, 38.2, 1.5, 0.22);
    for (let i = 0; i <= n && !lo; i++) k.prism('stone', rect(56.9, s1 - 1.5 - sp * i - 0.55, 57.25, s1 - 1.5 - sp * i + 0.55), 33, 55.9);
    k.roof('sky', 43, s0, 50.8, s1, 56.4, 3.9, { axis: 'z', eave: 0.1, gk: 'stone' });
    // end elevation with its great arched window
    const e = endN ? [[56.9, s0], [36.8, s0]] : [[36.8, s1], [56.9, s1]];
    k.wall('stone', e[0], e[1], 33, 57.7, { top: [[20.1, 57.7], [14, 58.3], [10.05, 60.6], [6.1, 58.3], [0, 57.7]], open: [{ u: 10.05, y: 44.8, w: 7.4, h: 10, arch: 'round', depth: 0.9, trim: { k: 'lime', w: 0.8, p: 0.2, inner: 0.35 }, sill: { k: 'lime', h: 0.4 }, mull: { k: 'lime', n: 5, w: 0.28, tr: [5.6] } }, ...row(3, 4.5, 15.6, { y: 40.4, w: 1.8, h: 2.9, depth: 0.45, sill: { k: 'lime' } }), ...[2.4, 17.7].map(u => ({ u, y: 47, w: 1.1, h: 4.4, arch: 'round', depth: 0.4 }))] });
  };
  arm(-32, 28.2, true); arm(47.5, 107.6, false);
  const C = rect(32.3, 28.2, 60, 47.5); // entrance block
  k.wall('stone', [60, 47.5], [60, 28.2], 33, 63.9, { open: [{ u: 9.65, y: 47.6, w: 8.2, h: 11.4, arch: 'round', depth: 1.5, trim: { k: 'lime', w: 1.0, p: 0.3, inner: 0.5 }, mull: { k: 'lime', n: 5, w: 0.3, tr: [3.6, 7.2] } }, ...[2.3, 17].map(u => ({ u, y: 48.5, w: 1.3, h: 6.2, arch: 'round', depth: 0.5, trim: { k: 'lime', w: 0.3, p: 0.12 } })), ...row(7, 2.6, 16.7, { y: 60.1, w: 1.05, h: 2.3, arch: 'round', depth: 0.4, seg: 6 })] });
  k.wall('stone', [60, 28.2], [32.3, 28.2], 33, 63.9); k.wall('stone', [32.3, 47.5], [60, 47.5], 33, 63.9); k.wall('stone', [32.3, 28.2], [32.3, 47.5], 33, 63.9); k.cap('roof', C, 63.6);
  for (const s of [28.9, 32.2, 43.5, 46.8]) k.prism('stone', rect(60, s - 0.7, 60.7, s + 0.7), 33, 59.2, { topScale: 0.96 }); k.band('lime', C, 59.3, 0.4, 0.2); k.band('lime', C, 63.6, 0.7, 0.45, 'roof'); k.dentils('lime', C, 62.95, 0.65, 0.4, 0.35, 0.5);
  const oc = ngon(46.5, 37.8, 6.6, 8, Math.PI / 8); k.loop(oc, (a, b, i, L) => k.wall('stone', a, b, 63.6, 66.8, { open: row(2, 0.6, L - 0.6, { y: 64.4, w: 1.3, h: 1.9, arch: 'round', depth: 0.3, seg: 6 }) })); k.band('lime', oc, 66.6, 0.35, 0.35); k.pyramid('copper', ngon(46.5, 37.8, 6.9, 8, Math.PI / 8), 66.95, [46.5, 69.2, 37.8]);
  // porch with three bronze doors
  k.wall('lime', [63.7, 42.6], [63.7, 33.2], 36, 46.2, { open: row(3, 0.7, 8.7, { y: G + 1.3, w: 1.9, h: 3.9, arch: 'round', depth: 0.9, fill: 'door', trim: { k: 'lime', w: 0.25, p: 0.1 } }) }); k.wall('lime', [63.7, 33.2], [60, 33.2], 36, 46.2); k.wall('lime', [60, 42.6], [63.7, 42.6], 36, 46.2); k.cap('lime', rect(60, 33.2, 63.7, 42.6), 46.2); k.band('lime', rect(60, 33.2, 63.7, 42.6), 45.7, 0.7, 0.25); k.at(63.7, 0, 37.9, Math.PI / 2, 1, () => k.steps('lime', 0, G, 3.2, 10.5, 8, 0.165, 0.4));
  // ---- 1914 west wing facing Philosophers' Walk: tall arched bays in buff brick
  const w0 = -12.2, w1 = 94, bays = 16, bs = 6.4, op = []; for (let i = 0; i < bays; i++) { const u = 4.4 + bs * i; op.push({ u, y: 43.7, w: 3.6, h: 10.1, arch: 'round', depth: 0.65, trim: { k: 'lime', w: 0.45, p: 0.12 }, sill: { k: 'lime', h: 0.35 }, mull: { k: 'lime', n: 3, w: 0.2, tr: [4.2, 8.3] } }); for (const d of [-0.95, 0.95]) { op.push({ u: u + d, y: 36.7, w: 1.25, h: 2.5, arch: 'seg', depth: 0.4, seg: 4 }); op.push({ u: u + d, y: 56.7, w: 1.1, h: 1.9, depth: 0.35, sill: { k: 'lime' } }); } }
  k.wall('brick', [-40.6, w0], [-40.6, w1], 32, 61.8, { open: op }); k.wall('brick', [-18.8, w0], [-40.6, w0], 32, 61.8, { open: row(3, 2, 20, { y: 43.7, w: 3.6, h: 10.1, arch: 'round', depth: 0.65, trim: { k: 'lime', w: 0.45, p: 0.12 }, mull: { k: 'lime', n: 3, w: 0.2, tr: [4.2, 8.3] } }) }); k.wall('brick', [-40.6, w1], [-18.8, w1], 32, 61.8); k.wall('brick', [-18.8, w1], [-18.8, w0], 32, 61.8);
  const WP = rect(-40.6, w0, -18.8, w1); k.cap('roof', WP, 61.3); for (const [y, h, p] of [[42.2, 0.4, 0.2], [55.2, 0.3, 0.15], [59.2, 0.4, 0.25], [61.3, 0.6, 0.4]]) k.band('lime', WP, y, h, p, 'roof'); k.dentils('lime', WP, 60.6, 0.7, 0.4, 0.3, 0.5);
  for (const s of [3.8, 36.1, 68.4]) k.prism('brick', [[-40.6, s - 3.2], [-42.9, s - 2], [-42.9, s + 2], [-40.6, s + 3.2]], 32, 61.8, { cap: 'roof' });
  // ---- galleries and curatorial centre between the wings
  k.cap('roof', rect(-18.9, 1, 36.8, 27.6), 57);
  k.prism('conc', rect(-18.9, 27.5, 36.8, 108), 33, 60.8, { cap: 'roof' }); k.prism('conc', rect(-10.8, 58.2, 30.1, 105), 60.8, 65.3, { cap: 'roof' }); k.prism('conc', rect(-6.4, 64.7, 22.9, 97), 65.3, 69.6, { cap: 'roof' });
  k.wall('conc', [-18.9, 108.05], [36.8, 108.05], 33, 60.8, { open: [...row(9, 2, 54, { y: 44, w: 4.6, h: 1.7, depth: 0.3 }), ...row(9, 2, 54, { y: 50, w: 4.6, h: 1.7, depth: 0.3 }), ...row(9, 2, 54, { y: 55.5, w: 4.6, h: 1.7, depth: 0.3 })] }); k.prism('brick', rect(-40.6, 94, -18.9, 108), 32, 56, { cap: 'roof' });
  if (!lo) for (let i = 0; i < 9; i++) k.box('conc', -14 + (i % 3) * 14, i < 3 ? 60.8 : 69.6, 33 + (i / 3 | 0) * 28, 4 + (i % 2) * 2, 2.2, 3.2);
}
function build(lib, lod) {
  const k = new Kit(lib, { lod, seed: 41 }); crystal(k); k.at(0, 0, 0, ANG, 1, () => { wings(k);
    if (!lod) for (const s of [30, 45.5]) k.lampPost('bronze', 'lamp', 66.5, 38.4, s, 3.6); });
  if (!lod) { // glazed Bloor Street entrance under the overhang
    k.at(-1.5, 0, -33.6, Math.PI + 0.72, 1, () => { k.wall('frame', [-3.6, 2.4], [3.6, 2.4], 38.4, 42.1, { open: row(4, 0.25, 6.95, { y: 38.75, w: 1.5, h: 2.75, depth: 0.12, fill: 'cglass' }) }); k.box('frame', 0, 42.1, 1.2, 7.8, 0.3, 3.2); k.box('clad', -3.6, 38.4, 1.2, 0.25, 3.7, 2.4); k.box('clad', 3.6, 38.4, 1.2, 0.25, 3.7, 2.4); k.light(0, 41.5, 4, 16, 0xfff0dc, 1.2); });
    k.light(-20, 42, -31, 18, 0xe8ecff); k.light(18, 42, -48, 18, 0xe8ecff);
  }
  const up = { color: 0xffc78c, k: 0.55, y: 38.5, h: 11, step: 7.6 };
  return k.done({ clad: cladding(lib, { color: 0xb3afa6, strip: 0.32, panel: 5.5, seam: 0.5, rough: 0.45, metal: 0.5, upK: 0.1 }), cglass: glass(lib, { tint: 0x1d2a33, lit: 1, litColor: 0xffe2b8, glow: 0.75, blinds: 0, pane: [2.2, 0, 0.09], bar: 0x34383a, double: true }), frame: lib.mat({ color: 0x3b3f42, metalness: 0.6, roughness: 0.45 }),
    stone: stone(lib, { pbr: 'sandstone', scale: 3, color: 0xb09a76, course: [0.42, 1.1, 0.03, 0.26], bump: 1.4, up }), brick: stone(lib, { pbr: 'brick_buff', scale: 2, color: 0xa98f66, up }), lime: stone(lib, { pbr: 'limestone', scale: 3, color: 0xbfb49c, up }), conc: stone(lib, { pbr: 'concrete_panels', scale: 4, color: 0x9d988c }), roof: stone(lib, { pbr: 'roof_gravel', scale: 3, color: 0x77746c }),
    sky: glass(lib, { tint: 0x55666c, metal: 0.5, pane: [1.2, 0, 0.09], bar: 0x6d7a74, lit: 0.6, blinds: 0, glow: 0.4 }), copper: stone(lib, { pbr: 'roof_copper', scale: 3, color: 0x6c9080 }), bronze: lib.mat({ color: 0x3a3128, metalness: 0.7, roughness: 0.45 }), door: stone(lib, { color: 0x4a3626, rough: 0.45, metal: 0.55 }), glass: glass(lib, { pane: [0.6, 0.8, 0.045], lit: 0.45 }), lamp: lamp(lib) }, [X, Z], 'rom');
}
const eb = [[36.8, -32], [57, -32], [57, 28.2], [60, 28.2], [60, 47.5], [57, 47.5], [57, 107.6], [36.8, 107.6]], cb = [38, 23, 24, 37, 15, 16, 40].map(i => [V[i][0] + X, V[i][2] + Z]);
export default {
  id: 'rom', name: 'Royal Ontario Museum', x: X, z: Z, y: 0, near: 900,
  footprint: [...W([[57.5, -33], [64, 30], [64, 46], [57.5, 108.5], [-41, 108.5], [-43, 33], [-41, -13]]), [X - 45, Z - 22], [X - 5, Z - 29], [X + 3, Z - 45], [X + 32, Z - 55]],
  info: { built: '1914; east wing 1933; Crystal 2007', architect: 'Darling & Pearson; Chapman & Oxley; Studio Daniel Libeskind', height: 37, text: "Canada's largest museum. The Michael Lee-Chin Crystal, five interlocking aluminium and glass prisms, opened over Bloor Street in 2007 between the older Romanesque-style wings." },
  solids: [{ poly: W(eb), y0: 30, y1: 58 }, { poly: W(rect(60, 33.2, 63.7, 42.6)), y0: 30, y1: 46 }, { poly: W(rect(-40.6, -12.2, -18.8, 108)), y0: 30, y1: 61.8 }, { poly: W(rect(-18.9, 20, 36.8, 108)), y0: 30, y1: 60.8 }, { poly: [...cb, ...W([[36.8, 27], [-18.8, 27], [-18.8, -12]])], y0: 30, y1: 60 }],
  build: (lib) => build(lib, 0), buildFar: (lib) => build(lib, 1),
};
