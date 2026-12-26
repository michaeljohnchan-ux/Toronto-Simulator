import { WB, THREE, kit, rect, ring, corridor, offset, yawOf, nightLights, ground, survey, solidsOf, flag } from './_waterfront_lib.js';
import DATA from './_waterfront_data.js';
// Fort York: buildings at their Overture footprints with lidar ridge heights; rampart walls on the mapped wall lines.
const O = [-1300, 420], D = Math.PI / 180, V = DATA.fyvc, AR = DATA.armoury;
// x, z, length, width, angle, ridge y, kind
const B = [[-1384, 438, 32, 7, 61, 12.4, 'brick'], [-1366, 471, 31, 7, 60, 12.3, 'brick'], [-1377, 395, 35, 11, 11, 14.2, 'brick'], [-1282, 388, 44, 9, 12, 12.7, 'white'], [-1341, 449, 14, 10, 61, 12, 'stone'], [-1213, 384, 13, 10, -35, 13, 'brick'], [-1268, 414, 19, 13, -26, 15.6, 'block'], [-1189, 395, 14, 13, -29, 15.3, 'block']];
const WALLS = [[[-1193, 406], [-1195, 403], [-1255, 443], [-1250, 454], [-1256, 464], [-1266, 466], [-1271, 464], [-1276, 456], [-1359, 511], [-1371, 515], [-1378, 501], [-1370, 493], [-1384, 465]], [[-1390, 458], [-1404, 432], [-1426, 434], [-1442, 415], [-1429, 404], [-1418, 386], [-1386, 380], [-1343, 387], [-1332, 369], [-1305, 368], [-1252, 379], [-1200, 353]], [[-1195, 355], [-1178, 371], [-1171, 370], [-1161, 375], [-1181, 394], [-1179, 399]]];
const GUNS = [[-1437, 414, -1, 0.2], [-1424, 429, -0.4, 1], [-1370, 508, -0.3, 1], [-1356, 506, 0.6, 0.8], [-1263, 461, 0.2, 1], [-1252, 459, 1, 0.5], [-1167, 377, 1, 0.1], [-1180, 389, 0.8, 0.7]];
function win(b, x, y, z, ry, w = 0.95, h = 1.5, k = 'g:#2b363a') { b.at(x, y, z, ry, 1, () => { const q = (c, a, e, f, g, d) => b.quad(c, [a, e, d], [f, e, d], [f, g, d], [a, g, d]); q('c:#eeeade', -w / 2 - 0.12, -0.12, w / 2 + 0.12, h + 0.12, 0.05); q(k, -w / 2, 0, w / 2, h, 0.07); q('c:#eeeade', -0.03, 0, 0.03, h, 0.085); q('c:#eeeade', -w / 2, h / 2 - 0.03, w / 2, h / 2 + 0.03, 0.085); }); }
const fort = {
  id: 'fort-york', name: 'Fort York National Historic Site', x: O[0], z: O[1], y: 0, near: 1100, far: 4500, hide: { building: [...B.map(q => rect(q[0], q[1], q[2] + 2, q[3] + 7, -q[4] * D))], tree: B.map(q => rect(q[0], q[1], q[2], q[3], -q[4] * D)) },
  info: { built: '1793, rebuilt 1813–15', text: 'Where Toronto began. The garrison was blown up during the American attack of April 1813 and rebuilt. It keeps the largest collection of War of 1812 buildings in Canada.' },
  solids: [...B.map(q => ({ poly: rect(q[0], q[1], q[2], q[3], -q[4] * D), y0: 5, y1: q[5] })), ...WALLS.flatMap(w => w.slice(1).map((p, i) => ({ poly: corridor([w[i], p], 0.8), y0: 3, y1: 9.6 })))],
  async build(lib, ctx) {
    const b = new WB(), h = await ground(ctx, -1460, 330, -1140, 530), lit = 'n:#8a6a38';
    B.forEach(([x, z, L, W, a, top, kind], bi) => { const g = h(x, z); b.at(x - O[0], g, z - O[1], -a * D, 1, () => {
      if (kind === 'block') { const e1 = 3, e2 = 5.4, rise = Math.max(1.8, top - g - e2); b.box('stone', 0, -0.8, 0, L - 1, 1.3, W - 1); b.box('log', 0, 0.4, 0, L - 1.4, e1 - 0.4, W - 1.4); b.box('log', 0, e1, 0, L, e2 - e1, W); b.hip('shingle', L, W, e2, rise, 0.6, L > W + 2 ? undefined : W / 2 - 0.4);
        for (const s of [-1, 1]) { for (let i = 0; i < Math.round(L / 2.4); i++) b.box('c:#1f1c19', -L / 2 + 1.4 + i * 2.4, e1 + 1.05, s * (W / 2 + 0.02), 0.55, 0.32, 0.06); for (let i = 0; i < Math.round(W / 2.4); i++) b.box('c:#1f1c19', s * (L / 2 + 0.02), e1 + 1.05, -W / 2 + 1.4 + i * 2.4, 0.06, 0.32, 0.55); for (const q of [-1, 1]) b.box('woodDark', q * L / 2, e1, s * W / 2, 0.3, e2 - e1, 0.3); } b.box('c:#4d3425', 0, 0.3, W / 2 - 0.66, 1.4, 2.2, 0.1); b.box('brick', 0, top - g - 1, 0, 0.9, 2, 0.9); return; }
      const wall = kind === 'white' ? 'c:#e8e6dc' : kind === 'stone' ? 'stone' : 'brick', e = kind === 'stone' ? 2.6 : 2.9, rise = Math.max(1.6, top - g - e); b.box('stone', 0, -0.8, 0, L + 0.1, 1.2, W + 0.1); b.box(wall, 0, 0.3, 0, L, e - 0.3, W); b.gable('shingle', wall, L, W, e, rise, 0.3);
      if (kind === 'stone' || L < 14) { b.box('c:#4d3425', 0, 0.3, W / 2 + 0.03, 1.4, 2.1, 0.1); for (const s of [-1, 1]) for (const q of [-1, 1]) b.box(wall, s * L * 0.42, 0, q * (W / 2 + 0.3), 0.8, 2, 0.6); return; }
      const n = Math.round(L / 3); for (let i = 0; i < n; i++) for (const s of [-1, 1]) { const p = -L / 2 + (i + 0.5) * L / n; if (s > 0 && i % 4 === 1) { b.box('c:#eeeade', p, 0.3, W / 2 + 0.03, 1.3, 2.3, 0.06); b.box('c:#31513f', p, 0.3, W / 2 + 0.06, 1, 2.1, 0.06); } else win(b, p, 1, s * W / 2, s > 0 ? 0 : Math.PI, 0.95, 1.4, (i * 7 + bi) % 3 ? 'g:#2b363a' : lit); }
      for (let i = 0; i < Math.max(2, Math.round(L / 11)); i++) b.box('brick', (i - (Math.max(2, Math.round(L / 11)) - 1) / 2) * 10.5, e + rise * 0.6, 0, 1.3, rise * 0.4 + 1.5, 0.8);
    }); });
    // ramparts: battered stone face, grass bank behind
    for (const w of WALLS) for (let i = 1; i < w.length; i++) { const A = w[i - 1], C = w[i], L = Math.hypot(C[0] - A[0], C[1] - A[1]), n = Math.max(1, Math.round(L / 6)), u = [(C[0] - A[0]) / L, (C[1] - A[1]) / L], m = [-u[1], u[0]]; for (let j = 0; j < n; j++) { const p = t => [A[0] + (C[0] - A[0]) * t, A[1] + (C[1] - A[1]) * t], a = p(j / n), c = p((j + 1) / n), ya = h(...a) + 0.75, yc = h(...c) + 0.75; b.beam('stone', [a[0] - O[0], ya - 0.9, a[1] - O[1]], [c[0] - O[0], yc - 0.9, c[1] - O[1]], 0.7, 2.6); b.beam('grass', [a[0] - O[0], ya + 0.42, a[1] - O[1]], [c[0] - O[0], yc + 0.42, c[1] - O[1]], 0.9, 0.14); } }
    // gates and guns
    for (const [x, z, a] of [[-1387, 461, 61 * D], [-1197, 354, 40 * D]]) b.at(x - O[0], h(x, z), z - O[1], -a, 1, () => { for (const s of [-1, 1]) { b.box('stone', s * 2.6, -0.5, 0, 1, 4, 1); b.box('stone', s * 2.6, 3.5, 0, 1.25, 0.25, 1.25); b.at(s * 2.1, 0, 0, s * 1.1, 1, () => b.box('woodDark', -s * 1, 0.1, 0, 2, 2.7, 0.12)); } });
    for (const [x, z, dx, dz] of GUNS) b.at(x - O[0], h(x, z), z - O[1], Math.atan2(dx, dz), 1, () => { for (const s of [-0.42, 0.42]) { b.box('c:#59646b', s, 0.35, -0.3, 0.14, 0.55, 1.9); for (const q of [-0.9, 0.35]) b.add('c:#2a2a2a', new THREE.CylinderGeometry(0.28, 0.28, 0.14, 10), new THREE.Matrix4().makeRotationZ(Math.PI / 2).setPosition(s * 1.25, 0.28, q)); } b.rod('g:#23272a', [0, 1, -1.1], [0, 1.12, 1.6], 0.24, 10, 0.16); b.box('woodDark', 0, -0.02, 0, 2.4, 0.1, 3.6); });
    flag(b, -1306 - O[0], h(-1306, 432), 432 - O[1], 17, 5, 0.3);
    nightLights(ctx, B.map(q => ({ x: q[0], y: 10, z: q[1] + q[3] / 2 + 5, intensity: 90, range: 20, color: 0xffdca6 })));
    return b.finish(ctx, { ...kit(lib), log: lib.mat({ pbr: 'wood_planks', scale: 2.6, color: 0xf0eee6 }) });
  },
  buildFar(lib, ctx) { const b = new WB(), K = { brick: 'c:#8d5542', white: 'c:#e3e1d8', stone: 'c:#9a958a', block: 'c:#8a8071' }; for (const [x, z, L, W, a, top, k] of B) b.at(x - O[0], 7.5, z - O[1], -a * D, 1, () => { const e = k === 'block' ? 5.4 : 3; b.box(K[k], 0, -1, 0, L, e + 1, W); b.gable('c:#5b5a57', K[k], L, W, e, Math.max(1.5, top - 7.5 - e), 0.3); }); return b.finish(ctx, kit(lib)); },
};
const centre = {
  id: 'fort-york-visitor-centre', name: 'Fort York Visitor Centre', x: V.o[0], z: V.o[1], y: 0, near: 800, far: 3500, hide: { building: V.f }, solids: solidsOf(V), info: { built: '2014', architect: 'Patkau Architects and Kearns Mancini', text: 'A long wall of weathering-steel plates that marks the old lake bluff beside the raised expressway.' },
  build(lib, ctx) {
    const b = new WB(), g = V.g, top = Array.isArray(V.p[0][2]) ? Math.max(...V.p[0][2]) : V.p[0][2]; survey(b, V, V.o, 'wGlass', 'grass'); const P = V.f[0].map(p => [p[0] - V.o[0], p[1] - V.o[1]]), c = P.reduce((s, p) => [s[0] + p[0] / P.length, s[1] + p[1] / P.length], [0, 0]);
    P.forEach((p, i) => { const q = P[(i + 1) % P.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]); if (l < 9) return; let nx = -(q[1] - p[1]) / l, nz = (q[0] - p[0]) / l; if (nx * ((p[0] + q[0]) / 2 - c[0]) + nz * ((p[1] + q[1]) / 2 - c[1]) < 0) { nx = -nx; nz = -nz; } const south = nz > 0.5, n = Math.round(l / 6); for (let j = 0; j < n; j++) { const t0 = (j + 0.06) / n, t1 = (j + 0.94) / n, lean = south ? (j % 3 ? 0.35 : 1.1) : 0.15, a = t => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t], A = a(t0), C = a(t1), y0 = g - 1 + (south && j % 5 === 2 ? 3.4 : 0), y1 = top + 0.7; const k = 'corten', o0 = 0.2 + lean, o1 = 0.15; b.quad(k, [A[0] + nx * o0, y0, A[1] + nz * o0], [C[0] + nx * o0, y0, C[1] + nz * o0], [C[0] + nx * o1, y1, C[1] + nz * o1], [A[0] + nx * o1, y1, A[1] + nz * o1]); } });
    b.text('FORT YORK', 20, top - 1.6, 11.5, -0.14 + 0.28, 1.3, { color: '#f0e6d8' }); nightLights(ctx, [-45, 0, 45].map(d => ({ x: V.o[0] + d, y: g + 5, z: V.o[1] + 14, intensity: 120, range: 24 })));
    return b.finish(ctx, { ...kit(lib), corten: lib.mat({ pbr: 'metal_panel', scale: 6, color: 0x7a4328, side: THREE.DoubleSide }), wGlass: lib.facade({ floor: 5, bay: 3, spandrel: 0.05, wall: 0x5a4a40, glass: 0x5d7a80, litRatio: 0.8 }) });
  },
};
const armoury = {
  id: 'fort-york-armoury', name: 'Fort York Armoury', x: AR.o[0], z: AR.o[1], y: 0, near: 900, far: 4000, hide: { building: AR.f }, solids: solidsOf(AR), info: { built: '1935', architect: 'Marani, Lawson and Morris', text: 'A militia drill hall under one of the largest lattice timber arched roofs in Canada.' },
  build(lib, ctx) { const b = new WB(); survey(b, AR, AR.o, 'wBrick', 'roof'); return b.finish(ctx, { ...kit(lib), wBrick: lib.facade({ floor: 4.6, bay: 4.2, frame: [1.2, 2], spandrel: 0.3, wall: 0x8f5a45, glass: 0x35454c, litRatio: 0.2, wallTex: 'brick', base: 1 }) }); },
  buildFar(lib, ctx) { const b = new WB(); survey(b, AR, AR.o, 'c:#865744', 'c:#77736c'); return b.finish(ctx, kit(lib)); },
};
export default [fort, centre, armoury];
