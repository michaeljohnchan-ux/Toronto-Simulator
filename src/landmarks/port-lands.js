import { WB, kit, ring, nightLights, survey, solidsOf } from './_waterfront_lib.js';
import DATA from './_waterfront_data.js';
// Richard L. Hearn Generating Station: stepped brick halls and the 215 m stack, massing from the 1 m lidar.
const H = DATA.hearn, O = H.o, S = [4309, -511], TOP = 214.4;
const stack = (b, k, seg) => { const n = 9, r = y => 8.3 - 4.3 * Math.pow(y / TOP, 0.8); for (let i = 0; i < n; i++) b.cyl(k, S[0] - O[0], 1 + (TOP - 1) * i / n, S[1] - O[1], r(TOP * i / n), r(TOP * (i + 1) / n), (TOP - 1) / n, seg, { cap: i === n - 1 ? 'c:#2a2826' : false }); };
export default {
  id: 'hearn-generating-station', name: 'Hearn Generating Station', x: O[0], z: O[1], y: 0, near: 1600, far: 16000, hide: { building: [...H.f, ring(...S, 10, 12), ring(4271.5, -487, 10, 12)] },
  info: { built: '1951', height: 215, text: 'A coal and gas power station closed in 1983. The turbine hall could hold several Parliament Buildings, and its 215 m stack is among the tallest in Canada.' },
  solids: [...solidsOf(H), { poly: ring(...S, 8.4, 12), y0: 0, y1: TOP }],
  build(lib, ctx) {
    const b = new WB(), g = H.g; survey(b, H, O, 'wHall', 'roofTar', i => ({ wall: H.p[i][2] < 25 ? 'wLow' : 'wHall' }));
    // brick parapets on every block, and tall window bays on the main turbine hall
    for (const [, P, Y] of H.p) { if (Array.isArray(Y)) continue; const q = Array.from({ length: P.length / 2 }, (_, j) => [P[j * 2], P[j * 2 + 1]]); q.forEach((p, j) => { const n = q[(j + 1) % q.length], l = Math.hypot(n[0] - p[0], n[1] - p[1]); if (l > 8) b.beam('c:#8d877b', [p[0], Y + 0.15, p[1]], [n[0], Y + 0.15, n[1]], 0.5, 0.55); }); }
    stack(b, 'stackC', 32); const sx = S[0] - O[0], sz = S[1] - O[1], r = y => 8.3 - 4.3 * Math.pow(y / TOP, 0.8); b.cyl('c:#5b5650', sx, TOP - 9, sz, r(TOP - 9) + 0.08, r(TOP) + 0.1, 9.1, 32, { cap: false });
    for (const y of [70, 140, 206]) { b.cyl('g:#5d6266', sx, y, sz, r(y) + 1.2, r(y) + 1.2, 0.15, 24, { floor: true }); b.rail('g:#5d6266', Array.from({ length: 17 }, (_, i) => [sx + Math.cos(i / 8 * Math.PI) * (r(y) + 1.15), y + 0.15, sz + Math.sin(i / 8 * Math.PI) * (r(y) + 1.15)]), 1.1, { step: 3, bars: 2 }); for (let i = 0; i < 4; i++) b.sphere('n:#ff2a1c', sx + Math.cos(i * 1.571) * (r(y) + 1), y + 1.5, sz + Math.sin(i * 1.571) * (r(y) + 1), 0.45, 6, 5); }
    for (let i = 0; i < 70; i++) { const y = 3 + i * 3; b.box('g:#6b7073', sx + r(y) + 0.3, y, sz, 0.12, 2.9, 0.7); }
    nightLights(ctx, [{ x: S[0], y: 8, z: S[1] + 14, intensity: 120, range: 30 }, { x: O[0] - 60, y: 8, z: O[1] + 108, intensity: 120, range: 30 }]);
    return b.finish(ctx, { ...kit(lib), stackC: lib.mat({ pbr: 'concrete', scale: 9, color: 0xb9b2a6 }), wHall: lib.facade({ floor: 13, bay: 6.4, frame: [2.4, 4], spandrel: 0.25, wall: 0x9a7a62, glass: 0x2b3336, litRatio: 0, wallTex: 'brick' }), wLow: lib.facade({ floor: 6, bay: 5, frame: [1.6, 3], spandrel: 0.35, wall: 0x9a7a62, glass: 0x2b3336, litRatio: 0.04, wallTex: 'brick' }) });
  },
  buildFar(lib, ctx) { const b = new WB(); survey(b, H, O, 'c:#8b7260', 'c:#5b5751'); stack(b, 'c:#aaa398', 14); b.sphere('n:#ff2a1c', S[0] - O[0], TOP + 1, S[1] - O[1], 1.2, 6, 4); return b.finish(ctx, kit(lib)); },
};
