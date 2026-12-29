import { WB, THREE, kit, rect, ring, rel, corridor, yawOf, nightLights, ground, survey, solidsOf, offset, band, waveFloor, waveDeck, muskoka, rng, pointInPoly, dome } from './_waterfront_lib.js';
import DATA from './_waterfront_data.js';
const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }, bump = (s, c, w) => Math.exp(-(((s - c) / w) ** 2));
// WaveDecks (West 8 + DTAH, 2008-09): outlines from Overture, heights from the lidar and the published 2.6 m swell
const SIM = waveFloor([175.2, 401.1], [234.1, 382], [178.7, 411.6], (s, t) => 1.62 + sm(0.8, 5.5, t) * (2 * bump(s, 11, 4.6) + 1.45 * bump(s, 29, 5) + 0.95 * bump(s, 46, 4.6) - 0.85 * bump(s, 20, 4) - 0.95 * bump(s, 38, 4)) - sm(6, 11, t) * 0.25);
const SPA = waveFloor([-387.9, 571.2], [-331.6, 553], [-384.9, 580.6], (s, t) => 1.35 + sm(0.5, 4, t) * (0.95 * bump(s, 21, 11) + 0.75 * bump(s, 53, 4) - 0.35 * bump(s, 41, 6)));
const REE = waveFloor([-35.8, 452.9], [6.9, 439.3], [-32.2, 464.4], (s, t) => 1.5 + sm(0.8, 6, t) * (1.05 * bump(s, 9, 6) - 0.55 * bump(s, 21, 5) + 1.2 * bump(s, 34, 5)));
const DECKS = [['simcoe-wavedeck', 'Simcoe WaveDeck', SIM], ['spadina-wavedeck', 'Spadina WaveDeck', SPA], ['rees-wavedeck', 'Rees WaveDeck', REE]];
const decks = DECKS.map(([id, name, F]) => ({
  id, name, x: F.at(F.L / 2, F.W / 2)[0], z: F.at(F.L / 2, F.W / 2)[1], y: 0, near: 700, far: 3000, hide: { tree: [F.poly], furniture: [F.poly], building: [F.poly] }, floors: [{ poly: F.poly, yAt: F.yAt }],
  info: { built: '2009', architect: 'West 8 and DTAH', text: 'A timber boardwalk that swells and dips like the lake, wrapping the head of a slip on Queens Quay.' },
  build(lib, ctx) { const b = new WB(), o = [this.x, this.z]; waveDeck(b, o, F); // steel handrail on the street side of the crests, light posts along the slip
    for (let i = 0; i < 6; i++) { const s = (i + 0.5) / 6 * F.L, p = F.at(s, 0.5), y = F.fn(s, 0.5), x = p[0] - o[0], z = p[1] - o[1]; b.rod('woodDark', [x, y - 0.3, z], [x + F.v[0] * 0.5, y + 8.5, z + F.v[1] * 0.5], 0.16, 8, 0.1); b.box('n:#ffe6bf', x + F.v[0] * 0.9, y + 8.2, z + F.v[1] * 0.9, 0.35, 0.12, 0.35); }
    nightLights(ctx, [0, 2, 4].map(i => { const p = F.at((i + 0.5) / 6 * F.L, 1.5); return { x: p[0], z: p[1], y: 9, intensity: 110, range: 20 }; })); const k = kit(lib); return b.finish(ctx, { ...k, wood: lib.mat({ pbr: 'wood_planks', scale: 2, color: 0xe8cda6 }) }); },
}));
const O = [343, 440], BEACH = [[-113.9, 587.8], [-8.6, 567.7], [-13.7, 551.4], [-33.2, 557.7], [-34.2, 554.8], [-98.5, 575.4], [-97.5, 578.2], [-115.2, 584]];
const STAGE = [[324.3, 512], [314.3, 483.7], [310, 483.1], [307.2, 480], [278.8, 488.9], [283.1, 497.3], [289.3, 504.6], [296.7, 509.7], [306, 513], [311.9, 513.5]], RINK = [[326.3, 471.3], [330.8, 486.6], [342.4, 483.9], [347.3, 485.8], [353.9, 491.9], [361.3, 503.2], [369.8, 509.4], [377.2, 508.9], [387.2, 503.1], [394.4, 504.3], [397.1, 508.1], [400.7, 506.8], [386.7, 463.2], [371.2, 457.3]];
const centre = {
  id: 'harbourfront', name: 'Harbourfront Centre', x: O[0], z: O[1], y: 0, near: 900, far: 6000, hide: { building: [...DATA.power.f, ...DATA.hfmain.f, STAGE], tree: [STAGE, RINK] },
  info: { built: '1926 / 1987', text: 'The Power Plant gallery fills a 1926 powerhouse and keeps its brick smokestack. The Concert Stage and the pond, a rink in winter, face the lake.' }, solids: [...solidsOf(DATA.power), ...solidsOf(DATA.hfmain), { poly: rect(303, 487, 26, 7, 0.3), y0: 0, y1: 2.9 }, { poly: ring(429.5, 455.5, 2.2, 10), y0: 0, y1: 36 }],
  build(lib, ctx) {
    const b = new WB(), o = O; survey(b, DATA.power, o, 'wPower', 'roofTar'); survey(b, DATA.hfmain, o, 'wHf', 'roof');
    { const x = 429.5 - o[0], z = 455.5 - o[1]; b.cyl('brick', x, 1.5, z, 2.25, 1.65, 33.4, 24); b.cyl('conc', x, 34.6, z, 1.95, 1.95, 1.1, 24); for (const y of [12, 22, 31]) b.cyl('c:#33373a', x, y, z, 2.12 - y * 0.012, 2.12 - y * 0.012, 0.16, 24); 'POWERPLANT'.split('').forEach((c, i) => b.text(c, x + 2.02 - i * 0.018, 30.4 - i * 1.55, z + 0.02, Math.PI / 2, 1.05, { color: '#f4f1e8' })); b.text('THE POWER PLANT', 423.9 - o[0], 10.4, 435.6 - o[1], yawOf(0.32, 0.95) + Math.PI, 0.9, { color: '#f2efe6' }); }
    b.text('HARBOURFRONT CENTRE', 306 - o[0], 7.2, 361.6 - o[1], yawOf(26, -8) + Math.PI, 0.95, { color: '#ffffff', bg: '#18539b' });
    { const R = rel(STAGE, o), g = 1.6; b.prism('white', offset(R, 1.2), 12.6, 13.5, { floor: 'c:#dfe2e0', topPoly: offset(R, -1.5) }); b.prism('g:#7d868a', offset(R, 0.7), 12, 12.6, { cap: false, floor: true }); for (const i of [0, 1, 4, 5, 6, 7, 8]) { b.cyl('g:#d9dddd', R[i][0], g - 1, R[i][1], 0.3, 0.3, 11.6, 12); const n = R[(i + 1) % R.length]; b.rod('g:#d9dddd', [R[i][0], 9.5, R[i][1]], [(R[i][0] + n[0]) / 2, 12.1, (R[i][1] + n[1]) / 2], 0.12, 6); }
      b.at(302.5 - o[0], g, 487.5 - o[1], yawOf(35, -10), 1, () => { b.box('concDark', 0, -0.4, 0, 27, 1.6, 9); b.box('woodDark', 0, 1.2, 0, 26, 0.08, 8.4); b.box('c:#24282b', 0, 1.2, -4.2, 24, 8, 0.3); for (const s of [-10, -5, 0, 5, 10]) b.box('n:#ffd8a0', s, 9.4, 2.5, 0.5, 0.35, 0.5); }); for (let i = 0; i < 6; i++) b.at(306 - o[0] + i * 0.55, g, 499.5 + i * 1.7 - o[1], yawOf(35, -10), 1, () => b.box('wood', 0, 0, 0, 22 - i * 1.6, 0.45, 0.5)); }
    b.cap('g:#6d8d9b', rel(RINK, o), 1.72); { const r = rel(RINK, o), q = r.concat([r[0]]); for (let i = 1; i < q.length; i++) b.beam('conc', [q[i - 1][0], 1.7, q[i - 1][1]], [q[i][0], 1.7, q[i][1]], 0.5, 0.4); }
    nightLights(ctx, [[303, 11, 494], [429, 6, 448], [310, 7, 356], [365, 8, 490]].map(([x, y, z]) => ({ x, y, z, intensity: 150, range: 24 })));
    const H = (wall, floor, bay, fr, sp, wt) => lib.facade({ floor, bay, frame: fr, spandrel: sp, wall, glass: 0x38505c, litRatio: 0.45, metal: 0.05, rough: 0.8, wallTex: wt }); return b.finish(ctx, { ...kit(lib), wPower: H(0x9c5a43, 5.6, 4.2, [0.9, 1.4], 0.35, 'brick_red'), wHf: H(0xc9b99b, 4.4, 3, [0.4, 0.5], 0.3, 'brick_buff') });
  },
  buildFar(lib, ctx) { const b = new WB(); survey(b, DATA.power, O, 'c:#9c5a43', 'c:#3a3a3a'); survey(b, DATA.hfmain, O, 'c:#b9a98d', 'c:#8f8d86'); b.cyl('c:#8a4a38', 429.5 - O[0], 1.5, 455.5 - O[1], 2.2, 1.7, 34, 10); b.prism('c:#eef0ee', rel(STAGE, O), 12, 13.4); return b.finish(ctx, kit(lib)); },
};
const hto = {
  id: 'hto-park', name: 'HTO Park', x: -61, z: 568, near: 600, far: 2500, y: 0, info: { built: '2007', architect: 'Janet Rosenberg, Claude Cormier', text: 'An urban beach with yellow umbrellas, laid out on former industrial piers.' }, floors: [],
  async build(lib, ctx) {
    const o = [-61, 568], b = new WB(), h = await ground(ctx, -130, 540, 10, 600), g = Math.max(...BEACH.map(p => h(...p))) + 0.04, r = rng(7); b.prism('sand', rel(BEACH, o), g - 0.6, g); b.prism('conc', offset(rel(BEACH, o), 0.35), g - 0.7, g - 0.05); const P = []; for (let i = 0; i < 260 && P.length < 37; i++) { const x = -112 + r() * 102, z = 552 + r() * 36; if (pointInPoly(x, z, offset(BEACH, -1.6)) && P.every(q => Math.hypot(q[0] - x, q[1] - z) > 4.3)) P.push([x, z]); }
    P.forEach(([x, z], i) => { b.umbrella('d:#f6c812', 'g:#e8e8e4', x - o[0], g, z - o[1], 1.55, 2.75, 10, 0.4, 0); b.cyl('conc', x - o[0], g, z - o[1], 0.35, 0.35, 0.12, 10); muskoka(b, 'c:#e9e2d2', x - o[0] + 1.1, g, z - o[1] + 0.4, r() * 0.8 - 0.4); if (i % 2) muskoka(b, 'c:#e9e2d2', x - o[0] - 1, g, z - o[1] + 0.6, r() - 0.5); }); return b.finish(ctx, kit(lib));
  },
};
// ---------------------------------------------------------------- Bathurst Quay: Malting silos, Ireland Park, Tip Top, Queen's Wharf light
const Q = [-900, 850], FIG = [[-694, 893, 0.2, 1], [-699, 896, 1.1, 0.95], [-703, 890.5, -0.6, 1], [-690.5, 888, 2.2, 0.8], [-706, 895.5, 0.4, 0.35]];
const quay = {
  id: 'bathurst-quay', name: 'Canada Malting Silos and Ireland Park', x: Q[0], z: Q[1], y: 0, near: 1000, far: 9000, hide: { building: [...DATA.malting.f, ...DATA.tiptop.f, rect(-1425, 772, 8, 8)] }, solids: [...solidsOf(DATA.malting), ...solidsOf(DATA.tiptop), { poly: ring(-1425, 772, 3, 8), y0: 0, y1: 12 }],
  info: { built: '1928', text: 'Concrete grain silos on the old quay stand over Ireland Park, where bronze figures by Rowan Gillespie recall the Famine migrants of 1847. The Tip Top clothing factory of 1929 is now lofts.' },
  build(lib, ctx) {
    const b = new WB(), o = Q; survey(b, DATA.malting, o, 'silo', 'roof', i => i === 4 ? { wall: 'wHead' } : {});
    const T = DATA.tiptop; survey(b, T, o, 'wTip', 'roof', i => [2, 3].includes(i) ? { wall: 'wPent' } : {}); { const f = rel(T.f[0], o); band(b, 'stone', f, 6.4, 7.2, 0.25); band(b, 'stone', f, 10, 10.6, 0.3); }
    // rooftop sign, set on a tilt, on a steel frame
    b.at(-1206 - o[0], 53.4, 815 - o[1], yawOf(0.79, -0.61) + Math.PI, 1, () => { b.push(new THREE.Matrix4().makeRotationZ(0.12)); for (let i = -5; i <= 5; i++) { b.rod('g:#5b6165', [i * 1.8, -3.4, -0.6], [i * 1.8, 3.4, -0.2], 0.08, 5); b.rod('g:#5b6165', [i * 1.8, -3.4, -2.6], [i * 1.8, 2.2, -0.3], 0.06, 5); } for (const y of [-2.8, 0, 2.8]) b.rod('g:#5b6165', [-9.4, y, -0.3], [9.4, y, -0.3], 0.07, 5); b.text('TIP TOP', 0, 1.7, 0, 0, 2.7, { color: '#ff4a36', weight: 800 }); b.text('TAILORS', 0, -1.7, 0, 0, 2.7, { color: '#ff4a36', weight: 800 }); b.pop(); });
    // Ireland Park: bronze figures and the split Kilkenny limestone wall
    for (const [x, z, a, s] of FIG) b.at(x - o[0], ctx.heightAt(x, z), z - o[1], a, s, () => { const k = 'g:#4b3d2c'; for (const q of [-0.13, 0.13]) b.rod(k, [q, 0, 0.05 * q], [q * 0.8, 1, 0], 0.065, 6, 0.09); b.lathe(k, 0, 0, [[0.2, 0.75], [0.17, 1], [0.13, 1.25], [0.19, 1.6], [0.2, 1.72], [0.05, 1.8]], 8); b.rod(k, [0.2, 1.68, 0], [0.32, 1.3, 0.12], 0.045, 5).rod(k, [0.32, 1.3, 0.12], [0.18, 1.12, 0.34], 0.04, 5); b.rod(k, [-0.2, 1.68, 0], [-0.3, s > 0.96 ? 2.05 : 1.3, 0.14], 0.045, 5).rod(k, [-0.3, s > 0.96 ? 2.05 : 1.3, 0.14], [-0.2, s > 0.96 ? 2.4 : 1.15, 0.3], 0.04, 5); b.sphere(k, 0, 1.94, 0.03, 0.125, 8, 6); });
    for (let i = 0; i < 9; i++) b.box('rock', -684 - o[0] - i * 1.9, 1, 893.5 + i * 1.25 - o[1], 1.5, 3.4 + (i % 3) * 0.25, 1.1, 0.58);
    // Queen's Wharf Lighthouse, 1861: octagonal, tapered, red
    { const x = -1425 - o[0], z = 772 - o[1]; b.cyl('conc', x, 1, z, 3.2, 3.2, 1.1, 8); b.cyl('c:#a33a2c', x, 2.1, z, 2.6, 1.7, 6.3, 8, { smooth: false }); b.cyl('c:#efe9dc', x, 8.3, z, 2.3, 2.3, 0.3, 8, { floor: true, smooth: false }); b.cyl('glass', x, 8.6, z, 1.2, 1.2, 1.7, 8); b.sphere('n:#ffdf98', x, 9.4, z, 0.35); b.cyl('c:#a33a2c', x, 10.3, z, 1.6, 0.1, 1.5, 8, { smooth: false }); b.box('c:#efe9dc', x, 2.1, z + 2.45, 0.9, 2, 0.3); }
    nightLights(ctx, [[-698, 4, 891], [-1206, 58, 812], [-1425, 5, 777]].map(([x, y, z], i) => ({ x, y, z, intensity: 90, range: 22, color: i === 1 ? 0xff5a40 : 0xffd8a8 })));
    const H = (wall, floor, bay, fr, sp, wt) => lib.facade({ floor, bay, frame: fr, spandrel: sp, wall, glass: 0x3a525b, litRatio: 0.4, metal: 0.05, rough: 0.8, wallTex: wt }); return b.finish(ctx, { ...kit(lib), silo: lib.mat({ pbr: 'concrete', scale: 6, color: 0xc9c3b6 }), wHead: H(0xb9b2a4, 5, 3.5, [2.4, 2.2], 0.45, 'concrete'), wTip: H(0xe5dac2, 4, 3, [0.5, 0.9], 0.25, 'limestone'), wPent: H(0x7e888c, 3.2, 1.6, [0.15, 0.12], 0.12) });
  },
  buildFar(lib, ctx) { const b = new WB(); survey(b, DATA.malting, Q, 'c:#bdb7aa', 'c:#99958c'); survey(b, DATA.tiptop, Q, 'c:#cfc5b0', 'c:#8f8d86'); return b.finish(ctx, kit(lib)); },
};
export default [...decks, centre, hto, quay];
