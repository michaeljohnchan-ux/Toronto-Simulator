import { WB, kit, rel, yawOf, nightLights, survey, solidsOf, band, pilasters, clock, offset } from './_waterfront_lib.js';
import DATA from './_waterfront_data.js';
const D = DATA.qqt, O = D.o, F = rel(D.f[0], O);
export default {
  id: 'queens-quay-terminal', name: "Queen's Quay Terminal", x: O[0], z: O[1], y: 0, near: 900, far: 9000, footprint: D.f[0], solids: [{ poly: D.f[0], y0: 0, y1: 35 }, ...solidsOf(D)],
  info: { built: '1927', architect: 'Moores and Dunford; Zeidler Roberts (1983)', height: 47, text: 'A concrete cold-storage warehouse turned into shops, offices and lofts, with four glazed storeys added on the roof.' },
  build(lib, ctx) {
    const b = new WB(); b.prism('wBase', F, 0.5, 35, { cap: 'roof' }); survey(b, D, O, 'wTop', 'roof'); band(b, 'cream', F, 5.9, 6.7, 0.35); band(b, 'cream', F, 30.6, 31.6, 0.4); band(b, 'cream', F, 34.4, 35.5, 0.6); pilasters(b, 'cream', F, 1.5, 34.4, 6.2, 1.1, 0.28, 12);
    const E = F.map((p, i) => [p, F[(i + 1) % F.length]]).filter(([p, q]) => Math.hypot(p[0] - q[0], p[1] - q[1]) > 30).sort((u, v) => u[0][1] + u[1][1] - v[0][1] - v[1][1])[0], [W, X] = E[0][0] < E[1][0] ? E : [E[1], E[0]], r = yawOf(X[0] - W[0], X[1] - W[1]) + Math.PI; // north entrance: canopy, clock, name
    const l = Math.hypot(X[0] - W[0], X[1] - W[1]), c = [(W[0] + X[0]) / 2 + (X[1] - W[1]) / l * 0.4, (W[1] + X[1]) / 2 - (X[0] - W[0]) / l * 0.4]; b.at(c[0], 2.3, c[1], r, 1, () => { b.box('cream', 0, 31, -1.4, 13, 12, 5); b.box('cream', 0, 43, -1.4, 14, 0.8, 6); b.box('copper', 0, 43.8, -1.4, 9, 1.6, 4); clock(b, 0, 38.6, 1.2, 0, 2.1); b.text("QUEEN'S QUAY TERMINAL", 0, 29.7, 1.25, 0, 1.5, { color: '#24403c' }); b.box('g:#2f5d55', 0, 4.4, 3, 18, 0.4, 5); for (const x of [-8, 0, 8]) b.rod('g:#2f5d55', [x, 4.8, 5], [x, 8.4, 1], 0.06, 5); b.box('n:#ffe3b4', 0, 4.25, 3, 14, 0.1, 0.4); });
    // lakeside arcade with green canopies
    const L = F.map((p, i) => [p, F[(i + 1) % F.length]]).filter(([p, q]) => Math.hypot(p[0] - q[0], p[1] - q[1]) > 40); for (const [p, q] of L) { const l = Math.hypot(q[0] - p[0], q[1] - p[1]), ang = yawOf(q[0] - p[0], q[1] - p[1]), n = Math.floor(l / 6.2); for (let i = 0; i < n; i++) { const t = (i + 0.5) / n; b.at(p[0] + (q[0] - p[0]) * t, 5.1, p[1] + (q[1] - p[1]) * t, ang, 1, () => b.box('c:#2e6b5e', 0, 0, 0, 4.6, 0.12, 3.4)); } }
    nightLights(ctx, [[521, 10, 336], [505, 9, 395], [548, 9, 400], [545, 9, 476]].map(([x, y, z]) => ({ x, y, z, intensity: 160, range: 26 })));
    return b.finish(ctx, { ...kit(lib), cream: lib.mat({ pbr: 'concrete', scale: 4, color: 0xf2e9d6 }), wBase: lib.facade({ floor: 4.05, bay: 3.1, frame: [0.5, 0.35], spandrel: 0.22, wall: 0xe6dcc6, glass: 0x3b5a58, litRatio: 0.4, metal: 0.05, rough: 0.8 }), wTop: lib.facade({ floor: 3.1, bay: 1.5, frame: [0.15, 0.1], spandrel: 0.15, wall: 0x4d7a70, glass: 0x4a6f6c, litRatio: 0.45 }) });
  },
  buildFar(lib, ctx) { const b = new WB(); b.prism('c:#cfc6b2', F, 0.5, 35, { cap: 'c:#8f8d86' }); survey(b, D, O, 'g:#5a7f79', 'c:#8f8d86'); return b.finish(ctx, kit(lib)); },
};
