// CIBC Square: 81 Bay (238 m) and 141 Bay (241 m) with the park over the rail corridor. Plans, facet lattice (7.5 x 19 m, +-0.45 m) and heights from the City of Toronto 2026 3D massing.
import { tower, S, K, rect, inset } from './_tower_kit.js';
const A = [[-20.1, -31], [-14.9, -31], [-14.9, -33.4], [15.1, -33.8], [15.1, -31.6], [20.3, -31.7], [21.5, 37.4], [16.4, 37.5], [16.4, 39.7], [-13.6, 40.3], [-13.7, 38.1], [-18.7, 38.2]];
const PODA = [[-22.2, -44], [-24.6, 31.9], [-20.9, 41.8], [-29.4, 59.1], [-9, 58.8], [74.9, 29.3], [73.4, -45.6]], WINGA = [[21.2, -34], [21.4, 37.4], [31.3, 42.1], [62.3, 31.9], [61.1, -34.7]];
const PARK = rect(-22, -118, 62, -45);
const N = [[-64, -27.4], [-32, -24.5], [-31.8, -23.5], [-30, -23.8], [7.3, -21.2], [8.8, -16], [5.4, 13.4], [2.9, 16.6], [-28.5, 13.6], [-34.6, 12.4], [-65.9, 9.4]].map(([u, v]) => [u + 45, v - 147]), NW = [[-64, -27.4], [-31.9, -24.8], [-34.6, 12.2], [-65.9, 9.4]].map(([u, v]) => [u + 45, v - 147]), PODN = [[6, -15.8], [65, -10.5], [62.9, 7.4], [62.7, 29.7], [4, 24]].map(([u, v]) => [u + 45, v - 147]);
// the north tower and its podium stand north of the tracks and hang over them: below 14 / 12.2 m only the part north of this line is built
const north = (P, [au, av], [bu, bv]) => { const o = [], f = ([u, v]) => (bu - au) * (v - av) - (bv - av) * (u - au); P.forEach((p, i) => { const q = P[(i + 1) % P.length], a = f(p), b = f(q); if (a <= 0) o.push(p); if (a < 0 !== b < 0) o.push([p[0] + (q[0] - p[0]) * a / (a - b), p[1] + (q[1] - p[1]) * a / (a - b)]); }); return o; };
const NB = north(N, [-21, -148.6], [54, -138.8]), PODB = north(PODN, [48, -139.9], [110, -129.6]);
const pts = (T, P, f) => { const E = T.edges(P); E.forEach((e, i) => { const b = [e.ax + e.dx * e.L, e.az + e.dz * e.L]; f([e.ax, e.az], b, e.L, i); }); };
export default tower({
  id: 'cibc-square', name: 'CIBC Square', x: 754, z: -187, g: 1.8, near: 520, foot: [PODA, N, PODN, PARK], solid: [[PODA, 22], [A, 236], [WINGA, 42], [NB, 14], [N, 240, 14], [PODB, 12.2], [PODN, 40, 12.2], [PARK, 16.4, 14.6]], floors: [[PARK, 16.4]],
  info: { built: '2021 and 2024', architect: 'WilkinsonEyre / Adamson Associates', height: 241, text: 'Two office towers skinned in diamond-shaped glass facets that catch the sun one by one. A hectare of park bridges the rail corridor between them, above the Union Station Bus Terminal.' },
  make(T) {
    const g = S.curtain({ fh: 4.1, bay: 1.5, gl: 'silver', fr: 'ALU', rgb: 0x9fb0b8, win: [0, 0.18, 1, 1] }), g2 = { ...g, gl: 'blue' }, low = S.curtain({ fh: 4.6, bay: 1.6, gl: 'bluegreen', fr: 'LGREY' }), lob = S.lobby({ fh: 9, bay: 3, win: [0, 0.01, 1, 0.95], fr: 'ALU' });
    const amp = 0.55, face = (P, y0, y1) => pts(T, P, (a, b, L, i) => L > 12 ? T.facets(g, a, b, y0, y1, { amp, phase: i & 1, dy: T.far ? 38 : 19, du: T.far ? 15 : 7.5 }) : T.panel(g2, T.edge(a, b), 0, L, y0, y1));
    // 81 Bay
    T.wall(lob, PODA, 0, 9, { skirt: true }).wall(low, PODA, 9, 22).roof(PODA, 22, { style: S.plain(0xa9b0b4, 'metal_panel') }).bands(0xc6ccd0, PODA, [8.6, 21.4], 0.8, 0.4).wall(low, WINGA, 22, 42, {}).roof(WINGA, 42, { style: S.plain(0xa9b0b4, 'metal_panel') });
    face(A, 22, 215); T.cap(A, 215); const c1 = A.map(([u, v]) => [u, v > 0 ? 1.2 : v]).filter((p, i, q) => i === 0 || Math.hypot(p[0] - q[i - 1][0], p[1] - q[i - 1][1]) > 0.1); T.wall(g, [[-20.1, -31], [-14.9, -33.4], [15.1, -33.8], [20.3, -31.7], [20.7, 0], [-19.5, 0]], 215, 236, { cap: {} }); T.wall(S.louvre({ rgb: 0x9aa6ad }), inset([[-19.5, 0], [20.7, 0], [21.5, 37.4], [-18.7, 38.2]], 2), 215, 221, { cap: {} });
    // 141 Bay
    T.wall(lob, NB, 0, 14, { skirt: true }).soffit(N, 14); face(N, 14, 217); T.cap(N, 217); face(NW, 217, 240); T.cap(NW, 238); T.wall(lob, PODB, 0, 12.2, { skirt: true }).soffit(PODN, 12.2).wall(low, PODN, 12.2, 40).roof(PODN, 40, { style: S.plain(0xa9b0b4, 'metal_panel') });
    // the park bridging the tracks: planted deck, paths, shrubs, glazed edge
    T.wall(S.plain(0xc2c2bd, 'concrete_panels'), PARK, 14.6, 16.4).soffit(PARK, 14.6).cap(PARK, 16.4, { kind: K.PAVER, layer: 'concrete', c: 0xb5b2aa }); for (const [a, b, c, d] of [[-18, -114, 16, -96], [-18, -90, 20, -70], [-16, -64, 26, -49], [26, -112, 56, -84], [32, -76, 58, -50]]) { T.box(0xb8b5ad, a, b, c, d, 16.4, 16.9, 'concrete'); T.cap(rect(a + 0.4, b + 0.4, c - 0.4, d - 0.4), 16.94, { kind: 45, layer: 'grass', c: 0x5d7a3c }); }
    if (!T.far) { const E = T.edges(PARK); for (const e of E) if (Math.abs(e.dz) > 0.5) T.rail([e.ax, e.az], [e.ax + e.dx * e.L, e.az + e.dz * e.L], 16.4, 1.3, 'glass', [205, 226, 224]); for (const v of [-115.6, -99.6, -84.2, -75.8, -60, -47]) /* between the tracks */ for (const u of [-18, 20, 58]) T.column(0xb5b3ad, u, v, 0, 14.6, 0.7);
      T.canopy(T.edges(PODA)[1], 2, 10, 5.4, 3); T.lamp(0, -16, 236); T.lamp(-4, -156, 240); }
  },
});
