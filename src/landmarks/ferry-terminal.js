import { WB, kit, rect, rel, yawOf, nightLights, offset, corridor } from './_waterfront_lib.js';
const O = [956, 226], R = [[983.3, 221.7], [977.1, 210.9], [965.3, 207.3], [963.9, 204.3], [936.9, 217.7], [929, 242.6], [942.4, 246.8], [979, 228.2], [980.4, 223.1]], A = yawOf(27, -13.4);
const DOCK = [[951, 257], [967, 248], [982, 240]], out = [0.45, 0.89];
export default {
  id: 'ferry-terminal', name: 'Jack Layton Ferry Terminal', x: O[0], z: O[1], y: 0, near: 700, far: 3500, footprint: R, info: { built: '1972', text: 'The gate to the Toronto Islands, named in 2013 for the city councillor and federal party leader Jack Layton.' },
  solids: [{ poly: rect(949, 221, 12, 5, A), y0: 0, y1: 5 }], floors: DOCK.map(d => ({ poly: corridor([[d[0] - out[0] * 6, d[1] - out[1] * 6], [d[0] + out[0] * 9, d[1] + out[1] * 9]], 5), y: 1.45 })),
  build(lib, ctx) {
    const b = new WB(), r = rel(R, O); b.prism('white', offset(r, 1), 4.9, 5.5, { cap: 'roof', floor: 'wood' }); b.prism('c:#1f6f63', offset(r, 1.08), 5.05, 5.3, { cap: false }); for (const [x, z] of offset(r, -0.8)) b.cyl('g:#dfe3e2', x, 0.8, z, 0.18, 0.18, 4.1, 10);
    b.at(949 - O[0], 1.4, 221 - O[1], A, 1, () => { b.box('wTick', 0, 0, 0, 12, 3.5, 5); for (let i = -2; i <= 2; i++) b.box('n:#ffe9c4', i * 2.2, 2.6, 2.6, 1.3, 0.3, 0.08); });
    b.at(964 - O[0], 1.4, 230 - O[1], A, 1, () => { for (let i = -5; i <= 5; i++) { b.box('g:#aeb6b8', i * 1.8, 0, 0, 0.14, 1.05, 1.5); b.rod('g:#aeb6b8', [i * 1.8 + 0.1, 0.8, 0], [i * 1.8 + 0.9, 0.8, 0], 0.03, 4); } });
    b.at(950.4 - O[0], 1.4, 210.2 - O[1], A + Math.PI, 1, () => { b.box('c:#1b4f8f', 0, 4.15, -0.3, 15, 1.4, 0.3); b.text('JACK LAYTON FERRY TERMINAL', 0, 4.85, -0.1, Math.PI * 0, 0.7, { color: '#ffffff' }); });
    for (const d of DOCK) b.at(d[0] - O[0], 0, d[1] - O[1], yawOf(out[1], -out[0]), 1, () => { b.box('wood', 0, 1.1, 1.5, 5, 0.35, 15); for (const s of [-1, 1]) { for (const z of [-4, 2, 8]) b.cyl('woodDark', s * 2.7, -3, z, 0.22, 0.22, 5.8, 8); b.box('g:#d9b62c', s * 2.4, 3.9, 6.5, 0.25, 0.3, 4); b.box('g:#566066', s * 2.4, 1.4, 8.4, 0.3, 4.2, 0.3); } b.box('g:#566066', 0, 5.5, 8.4, 5.2, 0.35, 0.35); b.box('n:#ff5a4a', 2.4, 5.9, 8.4, 0.2, 0.2, 0.2); });
    nightLights(ctx, [[950, 4.4, 214], [965, 4.4, 224], [951, 5, 255], [982, 5, 238]].map(([x, y, z]) => ({ x, y, z, intensity: 90, range: 17 }))); return b.finish(ctx, { ...kit(lib), wTick: lib.facade({ floor: 3.4, bay: 2, spandrel: 0.35, wall: 0xe9ecea, glass: 0x39525c, litRatio: 0.9 }) });
  },
};
