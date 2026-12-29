// OCAD University, Sharp Centre for Design. Tabletop corners, roof height and brick building footprint measured from 1 m lidar and Overture.
import { Kit, stone, glass, lamp, frame, row, rect } from './_midtown_kit.js';
const X = -355.5, Z = -1148.5, ANG = 0.311, toW = frame(ANG, X, Z), W = (p) => p.map(([e, s]) => toW(e, s));
const HW = 16.3, HL = 42.5, Y0 = 46, Y1 = 55.5, G = 19.3, BY = 36;
// pencil legs: [foot e,s, head e,s, colour]
const LEGS = [[19, -38, 13, -30, 'c0'], [19, -24, 13, -33, 'c1'], [19.4, -12, 13.5, -3, 'c2'], [19.2, 2, 13.5, -6, 'c3'], [19, 14, 13, 22, 'c4'], [18.6, 27, 13, 19, 'c5'], [15, 41, 9, 33, 'c1'], [4, 38, 11, 30, 'c0'], [-13, 40, -8, 32, 'c3'], [-3, 25, -10, 34, 'c5'], [-14, 13.5, -9, 21, 'c2'], [-3, 14, -11, 22, 'c4']];
function pixels(k, a, b, y0, y1, n0) { // scattered black pixels and windows on the white corrugated skin
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]), U = [(b[0] - a[0]) / L, 0, (b[1] - a[1]) / L], N = [-U[2], 0, U[0]], C = 1.32, nx = Math.floor(L / C), ny = Math.floor((y1 - y0) / C);
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) { const r = k.rnd(); if (r > 0.27) continue; const win = r < 0.075, w = win ? 1.15 : C * (r < 0.12 ? 2 : 1), h = win ? 1.15 : C * (r > 0.23 ? 2 : 1), u = i * C + 0.3, v = y0 + j * C + 0.1, m = win ? 'glass' : 'black', d = win ? 0.05 : 0.03; if (u + w > L || v + h > y1) continue; const p = (q, y) => [a[0] + U[0] * q + N[0] * d, y, a[1] + U[2] * q + N[2] * d], id = Math.floor(k.rnd() * 255) * 16 + 8; k.quad(m, p(u, v), p(u + w, v), p(u + w, v + h), p(u, v + h), win ? [[id - 0.6, 0], [id + 0.6, 0], [id + 0.6, 1.2], [id - 0.6, 1.2]] : undefined); }
}
function build(lib, lod) {
  const k = new Kit(lib, { lod, seed: 23 }); k.at(0, 0, 0, ANG, 1, () => {
    const T = rect(-HW, -HL, HW, HL); k.prism('white', T, Y0, Y1, { cap: 'roof', floor: 'under' }); k.prism('white', rect(-9, -18, 8, 14), Y1, Y1 + 2.4, { cap: 'roof' });
    if (!lod) { k.loop(T, (a, b) => pixels(k, a, b, Y0, Y1)); for (let i = 0; i < 120; i++) { const e = -HW + 1 + k.rnd() * (HW * 2 - 4), s = -HL + 1 + k.rnd() * (HL * 2 - 5), w = 1.3 * (1 + (k.rnd() * 2 | 0)), l = 1.3 * (1 + (k.rnd() * 2 | 0)); k.quad('black', [e, Y0 - 0.03, s], [e + w, Y0 - 0.03, s], [e + w, Y0 - 0.03, s + l], [e, Y0 - 0.03, s + l]); }
      for (let i = 0; i < 6; i++) for (const e of [-7, 7]) { const s = -30 + i * 13; k.cyl('lamp', e, Y0 - 0.12, s, 0.45, 0.45, 0.1, 10, { floor: true }); } k.light(8, 42, 28, 34, 0xfff2dc, 1.6); k.light(8, 42, -20, 34, 0xfff2dc, 1.6); }
    for (const [fe, fs, he, hs, c] of LEGS) { const f = [fe, G - 0.4, fs], h = [he, Y0, hs], q = (t) => f.map((v, i) => v + (h[i] - v) * t), sg = lod ? 5 : 14; if (lod) { k.limb(c, f, h, 0.45, 0.45, 4); continue; } k.limb(c, q(0.09), q(0.9), 0.48, 0.48, sg); k.limb('steel', f, q(0.09), 0.16, 0.48, sg); k.limb('steel', q(0.9), h, 0.48, 0.2, sg); }
    // circulation core in red and the glazed stair tying the box to the older building
    k.prism('red', rect(-6, 10.2, 1.5, 17), G - 1, Y0); k.wall('glassw', [1.6, 17], [1.6, 10.2], G, Y0); 
    // 1957/1963 brick building below
    const w = (a, b, n) => { const L = Math.hypot(b[0] - a[0], b[1] - a[1]); k.wall('brick', a, b, G - 3, BY, { open: [20.4, 24.4, 28.4, 32.2].flatMap(y => row(n, 1, L - 1, { y, w: Math.min(4.6, (L - 2) / n * 0.72), h: 2.3, depth: 0.25, fill: 'glassw', min: 9, sill: { k: 'conc' } })) }); };
    w([13, 10], [13, -91], 17); w([-28.8, -91], [-28.8, 10], 17); w([-28.8, 10], [13, 10], 7); w([13, -91], [-28.8, -91], 7); const B = rect(-28.8, -91, 13, 10); k.cap('roof', B, BY); k.band('conc', B, BY - 0.6, 0.8, 0.15, 'roof'); k.band('conc', B, 23.3, 0.3, 0.08, 'conc');
    if (!lod) { k.prism('glassw', rect(13, -6, 16.5, 7), G - 0.5, 23.2, { cap: 'red' }); k.light(18, 22.6, 0, 14); for (let i = 0; i < 5; i++) k.box('conc', -20 + (i % 2) * 12, BY, -82 + i * 8, 5, 2.4, 4); }
  });
  const c = (color) => lib.mat({ color, roughness: 0.35, metalness: 0.15 }), up = { color: 0xfff0dc, k: 0.3, y: 45, h: 20 };
  return k.done({ white: stone(lib, { color: 0xe9e9e4, rough: 0.5, metal: 0.05, dirt: 0.25, course: [0.16, 6.6, 0.02, 0.04], up }), under: stone(lib, { color: 0xe0e0da, rough: 0.6, metal: 0, dirt: 0.2, up: { ...up, k: 0.5 } }), black: lib.mat({ color: 0x141516, roughness: 0.4 }), roof: stone(lib, { pbr: 'roof_gravel', scale: 3, color: 0x8b8983 }), brick: stone(lib, { pbr: 'brick_buff', scale: 2, color: 0xa08a6c }), conc: stone(lib, { pbr: 'concrete', scale: 4, color: 0xa19d94 }),
    red: c(0xb3211d), c0: c(0xc8261e), c1: c(0x1c1c1e), c2: c(0xe8a80e), c3: c(0x1f4fa8), c4: c(0x5e2a86), c5: c(0xe3e1da), steel: lib.mat({ color: 0x55585c, metalness: 0.7, roughness: 0.4 }), glass: glass(lib, { lit: 0.6, litColor: 0xfff0d0, blinds: 0.1 }), glassw: glass(lib, { pane: [1.15, 1.15, 0.06], bar: 0x55585a, lit: 0.5, litColor: 0xffe9c4 }), lamp: lamp(lib, 0xfff0d8, 0.4, 3) }, [X, Z], 'ocad');
}
export default {
  id: 'ocad', name: 'OCAD University, Sharp Centre for Design', x: X, z: Z, y: 0, near: 800, footprint: W(rect(-29.5, -92, 20, 43)),
  info: { built: '2004', architect: 'Will Alsop with Robbie/Young + Wright', height: 36, text: 'A two-storey black and white box, 85 m long, standing 26 m above the ground on twelve multicoloured steel legs over the older college building.' },
  solids: [{ poly: W(rect(-28.8, -91, 13, 10)), y0: 15, y1: BY }, { poly: W(rect(-6, 10, 1.6, 17)), y0: 15, y1: Y0 }, { poly: W(rect(-HW, -HL, HW, HL)), y0: Y0, y1: Y1 }, ...LEGS.map(l => ({ poly: W(rect(l[0] - 0.4, l[1] - 0.4, l[0] + 0.4, l[1] + 0.4)), y0: 15, y1: 23 }))],
  build: (lib) => build(lib, 0), buildFar: (lib) => build(lib, 1),
};
