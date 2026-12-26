// Robarts Library, Thomas Fisher Rare Book Library, Claude Bissell Building and Robarts Common. Plan from Overture, heights from 1 m lidar.
import { Kit, stone, glass, lamp, frame, row, rect, grow, sub, unit } from './_midtown_kit.js';
const X = -1064, Z = -2407, ANG = 0.3, toW = frame(ANG, X, Z), W = (p) => p.map(([e, s]) => toW(e, s)), G = 34.6;
const TRI = [[-16, -50.5], [69.5, -1.5], [-16, 48.5]], CX = [12.5, -1.2];
// triangle scaled about its centre by an inset of d metres, corners chamfered by c
const tri = (d, c) => { const P = TRI.map(([e, s]) => { const v = [e - CX[0], s - CX[1]], l = Math.hypot(...v); return [CX[0] + v[0] * (l - 2 * d) / l, CX[1] + v[1] * (l - 2 * d) / l]; }), o = []; P.forEach((p, i) => { const a = P[(i + 2) % 3], b = P[(i + 1) % 3], t = (q) => { const l = Math.hypot(q[0] - p[0], q[1] - p[1]); return [p[0] + (q[0] - p[0]) * c / l, p[1] + (q[1] - p[1]) * c / l]; }; o.push(t(a), t(b)); }); return o; };
const FISH = [[50, 38], [48, 37], [45, 39], [41, 37], [39, 38], [37, 37], [33, 39], [33, 42], [36, 43], [36, 48], [29, 52], [27, 51], [25, 52], [25, 62], [34, 67], [44, 61], [45, 57], [47, 56], [51, 57], [61, 51], [61, 41], [53, 37]];
const BISS = [[65, -67], [42, -80], [33, -76], [33, -74], [24, -69], [24, -59], [32, -55], [33, -42], [37, -39], [48, -46], [56, -41], [65, -45]];
// concrete wall with triangular fins and continuous slots between them
function finned(k, a, b, y0, y1, { sp = 2.7, d = 0.8, slot = [0, 0], w = 0.55, skip } = {}) {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(L / sp)), ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L, nx = -uz, nz = ux, ok = (u) => !skip || !skip(u, L);
  k.wall('conc', a, b, y0, y1, { open: slot[1] ? Array.from({ length: n }, (_, i) => (i + 0.5) / n * L).filter(ok).map(u => ({ u, y: slot[0], w, h: slot[1] - slot[0], depth: 0.5, min: 99 })) : [] }); if (k.lod) return;
  for (let i = 0; i <= n; i++) { const u = i / n * L; if (!ok(u)) continue; const p = (t, dd) => [a[0] + ux * t + nx * dd, a[1] + uz * t + nz * dd], l = p(u - 0.55, 0), m = p(u, d), r = p(u + 0.55, 0); k.quad('conc', [l[0], y0, l[1]], [m[0], y0, m[1]], [m[0], y1, m[1]], [l[0], y1, l[1]]).quad('conc', [m[0], y0, m[1]], [r[0], y0, r[1]], [r[0], y1, r[1]], [m[0], y1, m[1]]); k.tri('conc', [l[0], y0, l[1]], [r[0], y0, r[1]], [m[0], y0, m[1]]); }
}
function build(lib, lod) {
  const k = new Kit(lib, { lod, seed: 12 }); k.at(0, 0, 0, ANG, 1, () => {
    const up = tri(0, 5), shaft = tri(5, 9), pod = tri(-1.5, 12), near = (u, L) => L > 40 && Math.min(Math.abs(u - L * 0.32), Math.abs(u - L * 0.68)) < 3.6;
    // podium terrace, glazed lower floors, finned shaft
    k.prism('conc', pod, G - 3, 38.6, { cap: 'pave' }); k.loop(shaft, (a, b, i, L) => k.wall('conc', a, b, 38, 49.4, { open: row(Math.max(1, Math.round(L / 5.4)), 0.5, L - 0.5, { y: 39.2, w: 4.3, h: 8.6, depth: 0.9, fill: 'glassb', min: 20 }) })); k.band('conc', shaft, 49, 1.6, 1.6);
    k.loop(tri(4, 8), (a, b) => finned(k, a, b, 50.6, 67.4, { slot: [51.6, 66.4], w: 0.9, skip: near }));
    // projecting stack floors: deep overhang with splayed soffit, blank ribbed concrete, slit windows
    k.prism('conc', tri(4, 8), 66.6, 69.4, { topPoly: up, cap: false }); k.loop(up, (a, b) => { finned(k, a, b, 69.4, 93.6, { slot: [71.2, 91.6], skip: near }); }); for (const [y, h] of [[69.2, 0.9], [80.4, 0.7], [92.6, 1.9]]) k.band('conc', up, y, h, 0.95, 'roof'); k.cap('roof', up, 94);
    // stair and lift turrets, two to a side
    k.loop(tri(1.5, 6), (a, b, i, L) => { if (L < 40) return; const ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L, nx = -uz, nz = ux; for (const t of [0.32, 0.68]) { const p = (u, d) => [a[0] + ux * (t * L + u) + nx * d, a[1] + uz * (t * L + u) + nz * d], q = [p(-3.1, -2), p(-3.1, 3.6), p(-1.4, 5.8), p(1.4, 5.8), p(3.1, 3.6), p(3.1, -2)]; k.prism('conc', q, G - 3, 96, { cap: 'roof' }); if (!lod) { k.wall('conc', p(-1.4, 5.82), p(1.4, 5.82), G, 95.6, { open: Array.from({ length: 13 }, (_, j) => ({ u: 1.4, y: 40 + j * 4.1, w: 0.7, h: 2.9, depth: 0.4 })) }); } } });
    // mechanical penthouse: three splayed hoods round a hexagon
    k.prism('conc', tri(13, 22), 94, 99.6, { cap: 'roof', topScale: 0.96 }); for (let i = 0; i < 3; i++) { const v = TRI[i], c = [CX[0] + (v[0] - CX[0]) * 0.36, CX[1] + (v[1] - CX[1]) * 0.36]; k.at(c[0], 0, c[1], Math.atan2(v[0] - CX[0], v[1] - CX[1]), 1, () => k.prism('conc', [[-8, -7], [8, -7], [9, 2], [4, 7], [-4, 7], [-9, 2]], 94, 102.2, { topScale: 0.8, cap: 'roof' })); }
    // Thomas Fisher library (the peacock's head) with its lantern tower, and the link
    k.loop(FISH, (a, b, i, L) => L > 6 ? finned(k, a, b, G - 3, 59.6, { sp: 2.4, d: 0.7, slot: [40, 58], w: 0.4 }) : k.wall('conc', a, b, G - 3, 59.6)); k.cap('roof', FISH, 59.6); k.band('conc', FISH, 58.6, 1.6, 0.5, 'roof'); k.prism('conc', [[53, 46], [57, 43.5], [61.5, 46], [61.5, 50.5], [57, 53], [53, 50.5]], 50, 75, { cap: 'roof' });
    k.prism('conc', [[18, 31], [33, 39], [37, 37], [37, 19]], G - 3, 57.2, { cap: 'roof' }); k.prism('conc', [[17, -33], [37, -22], [37, -39], [33, -42]], G - 3, 57.2, { cap: 'roof' });
    k.loop(BISS, (a, b, i, L) => finned(k, a, b, G - 3, 64, { sp: 2.7, d: 0.7, slot: [40, 61.5], w: 0.8 })); k.cap('roof', BISS, 64); k.band('conc', BISS, 62.8, 1.5, 0.6, 'roof');
    // Robarts Common, 2022: five glazed storeys behind white fins on St George's west side
    const RC = [[-46, 32], [-46, -24], [-43, -33], [-27, -29], [-27, 38], [-34, 38], [-41, 36]]; k.prism('glassb', RC, G - 1, 58.8, { cap: 'roof' }); k.prism('white', rect(-41, -22, -31, 30), 58.8, 63.4, { cap: 'roof' }); for (let y = 39; y < 60; y += 4.8) k.band('white', RC, y, lod ? 0.5 : 0.45, 0.35, 'roof'); if (!lod) k.loop(RC, (a, b, i, L) => { const n = Math.round(L / 1.6), ang = Math.atan2(-(b[1] - a[1]), b[0] - a[0]); for (let j = 0; j < n; j++) { const t = (j + 0.5) / n; k.box('white', a[0] + (b[0] - a[0]) * t, 39, a[1] + (b[1] - a[1]) * t, 0.09, 19.8, 0.7, ang); } });
    k.prism('glassb', rect(-27, -4, -15, 4), G - 1, 47, { cap: 'roof' });
    if (!lod) { k.at(-19, 0, 42, -0.55, 1, () => k.steps('conc', 0, G, 6, 14, 12, 0.165, 0.5)); for (const [e, s] of [[-20, 40], [20, 38], [66, 10], [66, -12], [-20, -44], [14, -46]]) k.lampPost('iron', 'lamp', e, G, s, 4, 0.26); }
  });
  const upl = { color: 0xffd2a0, k: 0.4, y: 38, h: 13, step: 8 };
  return k.done({ conc: stone(lib, { pbr: 'concrete', scale: 4, color: 0x9a9284, course: [3.05, 5.4, 0.03, 0.08], dirt: 1.3, up: upl }), pave: stone(lib, { pbr: 'pavers', scale: 2, color: 0x8f897d }), roof: stone(lib, { pbr: 'roof_gravel', scale: 3, color: 0x7f7b72 }), white: stone(lib, { color: 0xdedcd4, rough: 0.5 }), glass: glass(lib, { pane: [0, 3.05, 0.35], bar: 0x6f695f, lit: 0.75, litColor: 0xffe3b0, blinds: 0.1 }), glassb: glass(lib, { pane: [1.43, 2.87, 0.08], bar: 0x33342f, lit: 0.85, litColor: 0xffe3b0, blinds: 0.1 }), iron: lib.mat({ color: 0x23272a, metalness: 0.6, roughness: 0.5 }), lamp: lamp(lib) }, [X, Z], 'robarts');
}
export default {
  id: 'robarts', name: 'Robarts Library', x: X, z: Z, y: 0, near: 800, footprint: W([[-47, 39], [-47, -34], [-18, -52], [20, -44], [24, -72], [42, -81], [66, -68], [66, -44], [48, -20], [70, -2], [62, 40], [62, 52], [34, 68], [24, 62], [24, 44], [-16, 50]]),
  info: { built: '1968-1973', architect: 'Mathers & Haldenby with Warner, Burns, Toan & Lunde', height: 67, text: 'The University of Toronto\'s fourteen-storey main humanities library, a concrete triangle nicknamed Fort Book. Seen with the Thomas Fisher Rare Book Library it is said to resemble a peacock.' },
  solids: [tri(3, 8), FISH, BISS, rect(-46, -30, -27, 38), [[18, 31], [33, 39], [37, 37], [37, 19]]].map(p => ({ poly: W(p), y0: 30, y1: 64 })).concat([{ poly: W(tri(0, 5)), y0: 67, y1: 94 }]),
  build: (lib) => build(lib, 0), buildFar: (lib) => build(lib, 1),
};
