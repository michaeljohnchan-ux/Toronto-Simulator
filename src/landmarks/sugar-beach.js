import { WB, THREE, kit, rect, ring, rel, yawOf, nightLights, ground, survey, solidsOf, band, muskoka, boulder, rng, place2, pointInPoly } from './_waterfront_lib.js';
import DATA from './_waterfront_data.js';
const O = [1560, -110], AX = yawOf(70, 138.6), f = place2([1546, -105.7], AX);           // local +x runs down the slip edge, local -z inland
const SAND = [f(-66, -4), f(68, -4), f(66, -22), f(20, -25), f(-40, -24), f(-62, -14)], ROCKS = [[...f(-22, -17), 6.4, 4, 1.9, 0.5, 5], [...f(-34, -36), 7.4, 4.6, 2.3, 1.2, 8]];
const LS = [[1746.3, -396.7, 0], [1765.2, -361.1, 1], [1791.5, -273.5, 2]];
const beach = {
  id: 'sugar-beach', name: "Canada's Sugar Beach", x: O[0], z: O[1], y: 0, near: 800, far: 3500, hide: { building: DATA.corus.f, tree: [SAND], furniture: [SAND] }, info: { built: '2010', architect: 'Claude Cormier + Associés', text: 'Pink umbrellas and candy-striped bedrock on a man-made beach across the slip from the Redpath sugar refinery.' },
  solids: [...solidsOf(DATA.corus), ...ROCKS.map(r => ({ poly: rect(r[0], r[1], r[2] * 0.8, r[3] * 0.8, r[5]), y0: 0, y1: 1.2 + r[4] * 0.7 })), ...LS.map(p => ({ poly: rect(p[0], p[1], 2, 1.2, 0.3), y0: 0, y1: 12 }))],
  async build(lib, ctx) {
    const b = new WB(), h = await ground(ctx, 1480, -460, 1840, -20), o = O, r = rng(21), g = Math.max(1.5, ...SAND.map(p => h(...p))) + 0.04; b.prism('sand', rel(SAND, o), g - 0.7, g); const P = []; for (let i = 0; i < 900 && P.length < 36; i++) { const p = f(-60 + r() * 124, -21 + r() * 15); if (pointInPoly(p[0], p[1], SAND) && ROCKS.every(k => Math.hypot(k[0] - p[0], k[1] - p[1]) > 6) && P.every(q => Math.hypot(q[0] - p[0], q[1] - p[1]) > 5.1)) P.push(p); }
    for (const [x, z] of P) { b.umbrella('d:#ee6fa8', 'g:#f1efec', x - o[0], g, z - o[1], 1.75, 2.85, 12, 0.62, 0.14); b.cyl('c:#d9d4cb', x - o[0], g, z - o[1], 0.4, 0.4, 0.1, 10); for (const s of [-1, 1]) { const q = [x + s * 1.1 * Math.sin(AX) - 0.4, z + s * 1.1]; muskoka(b, 'c:#f4f2ec', q[0] - o[0], g, q[1] - o[1], AX + Math.PI + r() * 0.7 - 0.35); } }
    for (const [x, z, L, W, H, a, s] of ROCKS) boulder(b, ['c:#c9443c', 'c:#c9443c', 'c:#f0ebe4', 'c:#f0ebe4'], x - o[0], h(x, z), z - o[1], L, W, H, a, s, 26);
    // granite promenade edge and bollards along the slip
    b.at(1546 - o[0], 0, -105.7 - o[1], AX, 1, () => { b.box('granite', 1, g - 0.6, -2, 142, 0.62, 3.8); b.box('woodDark', 1, g, 0, 142, 0.25, 0.35); for (let i = -9; i <= 9; i++) b.cyl('g:#23282b', i * 7.4, g, -0.9, 0.17, 0.13, 0.75, 10); });
    survey(b, DATA.corus, o, 'wCorus', 'roof'); { const c = DATA.corus.f[0].reduce((m, p) => p[0] < m[0] ? p : m); b.text('CORUS QUAY', 1611 - o[0], 25.4, -136.5 - o[1], yawOf(0.46, 0.89) + Math.PI, 1.6, { color: '#ffffff' }); }
    // Sherbourne Common: Light Showers (Jill Anholt, 2010), three 9 m arcs that pour water into the channel
    for (const [x, z] of LS) b.at(x - o[0], h(x, z), z - o[1], AX, 1, () => { const N = 9, C = i => { const t = i / N; return [Math.sin(t * 1.35) * 2.6 - 1.3, 9 * Math.sin(t * 1.45) / Math.sin(1.45)]; }; for (let i = 0; i < N; i++) { const [x0, y0] = C(i), [x1, y1] = C(i + 1), w = 1.5 - i * 0.09, v = 1.5 - (i + 1) * 0.09; b.quad('conc', [x0, y0, -w], [x0, y0, w], [x1, y1, v], [x1, y1, -v]).quad('conc', [x0 + 0.35, y0, w], [x0 + 0.35, y0, -w], [x1 + 0.35, y1, -v], [x1 + 0.35, y1, v]); for (const s of [-1, 1]) s > 0 ? b.quad('conc', [x0, y0, w], [x0 + 0.35, y0, w], [x1 + 0.35, y1, v], [x1, y1, v]) : b.quad('conc', [x0 + 0.35, y0, -w], [x0, y0, -w], [x1, y1, -v], [x1 + 0.35, y1, -v]); } for (let i = 0; i < 9; i++) b.rod('n:#7fb6ff', [1.45, 0.2, -0.65 + i * 0.163], [1.5, 8.8, -0.6 + i * 0.15], 0.012, 3); b.box('concDark', 1.4, -0.3, 0, 3, 0.45, 5); b.box('n:#88bbff', 1.45, 0.16, 0, 0.3, 0.06, 1.6); });
    nightLights(ctx, [...LS.map(p => ({ x: p[0], y: h(p[0], p[1]) + 5, z: p[1], color: 0x86b4ff, intensity: 120, range: 18 })), ...[-45, -15, 15, 45].map(s => { const p = f(s, -14); return { x: p[0], z: p[1], y: g + 5, color: 0xffd0dc, intensity: 80, range: 20 }; })]);
    return b.finish(ctx, { ...kit(lib), wCorus: lib.facade({ floor: 4.4, bay: 1.5, spandrel: 0.18, wall: 0xb9c2c4, glass: 0x4b676f, litRatio: 0.5 }) });
  },
  buildFar(lib, ctx) { const b = new WB(); survey(b, DATA.corus, O, 'g:#6f858b', 'c:#99978f'); b.prism('c:#d9c49a', rel(SAND, O), 0.5, 1.7); return b.finish(ctx, kit(lib)); },
};
const R = [1390, -30], RP = DATA.redpath, SH = yawOf(0.454, 0.891), SHC = [1445, -65];
const silos = [[1346.8, -47], [1353.2, -34]];
const redpath = {
  id: 'redpath-sugar', name: 'Redpath Sugar Refinery', x: R[0], z: R[1], y: 0, near: 900, far: 9000, hide: { building: [...RP.f, rect(...SHC, 156, 42, SH)] }, info: { built: '1958', architect: 'Gordon S. Adamson', text: 'Raw cane sugar still arrives here by ship from May to December, one of the last working industries on the central waterfront.' }, solids: [...solidsOf(RP), { poly: rect(...SHC, 156, 41, SH), y0: 0, y1: 20 }, ...silos.map(s => ({ poly: ring(...s, 7.6, 12), y0: 0, y1: 45 }))],
  build(lib, ctx) {
    const b = new WB(), o = R; survey(b, RP, o, 'wRed', 'roof', (i, p) => { const x = p[1][0] + RP.o[0], z = p[1][1] + RP.o[1], Y = p[2]; return Y < 13 ? { wall: 'metal' } : Y > 36 ? { wall: 'wTow' } : {}; });
    for (const [x, z] of silos) { b.cyl('siloW', x - o[0], 0, z - o[1], 7.6, 7.6, 45.5, 28); b.cyl('siloW', x - o[0], 45.5, z - o[1], 7.9, 7.9, 0.7, 28, { floor: true }); }
    b.at(SHC[0] - o[0], 0, SHC[1] - o[1], SH, 1, () => { b.box('metal', 0, 0.5, 0, 156, 13, 41); b.gable('roofShed', 'metal', 156, 41, 13.5, 15.8, 0.8); b.box('metal', 0, 29, 0, 150, 1.6, 2.6); for (let i = -12; i <= 12; i++) for (const s of [-1, 1]) b.box('concDark', i * 6.4, 0.5, s * 20.7, 0.5, 12.8, 0.5); b.text('REDPATH', -78.15, 17.6, 0, -Math.PI / 2, 3.6, { color: '#d5202c', weight: 800 }); b.text('REDPATH SUGAR', 10, 9.2, 21.05, 0, 2.6, { color: '#14407f' }); });
    // conveyor galleries on trestles, and the ship unloader at the wharf
    const gal = (A, B, w = 3) => { const a = [A[0] - o[0], A[2], A[1] - o[1]], c = [B[0] - o[0], B[2], B[1] - o[1]]; b.beam('metal', a, c, w, w); for (const t of [0.33, 0.7]) { const x = a[0] + (c[0] - a[0]) * t, z = a[2] + (c[2] - a[2]) * t, y = a[1] + (c[1] - a[1]) * t; b.rod('g:#6c767b', [x - 1.4, 0, z], [x - 0.6, y - w / 2, z], 0.2, 5).rod('g:#6c767b', [x + 1.4, 0, z], [x + 0.6, y - w / 2, z], 0.2, 5); } };
    gal([1337, -60, 41], [1380, -55, 34]); gal([1360, -40, 42], [1388, -52, 34]); gal([1328, -88, 34], [1392, -118, 15]); gal([1480, -48, 24], [1507, -76, 22], 2.4);
    b.at(1478 - o[0], 1.6, -47 - o[1], SH, 1, () => { for (const x of [-5, 5]) for (const z of [-3, 3]) b.rod('g:#c9a22a', [x, 0, z], [x * 0.6, 19, z * 0.6], 0.3, 6); b.box('g:#c9a22a', 0, 19, 0, 8, 3, 5); b.beam('g:#c9a22a', [0, 20, 0], [0, 27, 24], 1.2, 1.2); b.rod('g:#8b7a2c', [0, 31, 0], [0, 27, 24], 0.08, 4); b.rod('g:#c9a22a', [0, 22, 0], [0, 31, 0], 0.4, 6); });
    nightLights(ctx, [[1392, 9, -120], [1482, 10, -50], [1325, 12, -92]].map(([x, y, z]) => ({ x, y, z, intensity: 160, range: 28 })));
    const H = (wall, floor, bay, fr, sp, wt) => lib.facade({ floor, bay, frame: fr, spandrel: sp, wall, glass: 0x3d4f55, litRatio: 0.35, metal: 0.05, rough: 0.85, wallTex: wt }); return b.finish(ctx, { ...kit(lib), siloW: lib.mat({ pbr: 'concrete', scale: 6, color: 0xe2ded4 }), roofShed: lib.mat({ pbr: 'metal_panel', scale: 3, color: 0x8d989c }), wRed: H(0xa88b6c, 4.6, 3.4, [1.1, 1.4], 0.45, 'brick_buff'), wTow: H(0xb39a7c, 4.6, 5.2, [2.2, 3.6], 0.5, 'brick_buff') });
  },
  buildFar(lib, ctx) { const b = new WB(); survey(b, RP, R, 'c:#a08a70', 'c:#8f8d86'); for (const [x, z] of silos) b.cyl('c:#cfcabf', x - R[0], 0, z - R[1], 7.6, 7.6, 46, 12); b.at(SHC[0] - R[0], 0, SHC[1] - R[1], SH, 1, () => { b.box('c:#8f979a', 0, 0, 0, 156, 13.5, 41); b.gable('c:#8d989c', 'c:#8f979a', 156, 41, 13.5, 15.8, 0.8); }); return b.finish(ctx, kit(lib)); },
};
export default [beach, redpath];
