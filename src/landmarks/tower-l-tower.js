// L Tower (Daniel Libeskind, 205 m) and Meridian Hall. The sail profile of the north face is sampled from the City of Toronto 3D massing.
import { tower, S, K, rect, inset } from './_tower_kit.js';
// [y, v of the west end, v of the east end] of the curved back
const SAIL = [[10, -6.8, -8], [40, -7.6, -8.9], [80, -9.4, -10.7], [120, -11.1, -12.4], [140, -10.9, -12.2], [160, -9.1, -10.3], [172, -5.2, -6.5], [180, -0.5, -1.8], [188, 5.4, 4.1], [195, 11.5, 10.3], [200, 17, 14.2]];
const ring = ([, a, b]) => [[-15.1, a], [13.7, b], [14.8, 14.8], [-13.8, 23.1]], HALL = [[-1, -10.8], [47, -10.8], [47, 3], [61.5, 2.3], [58.3, -68.9], [43, -66.7], [27.5, -65.6], [-3.4, -66.2]];
const LOW = [[-15.1, -6.6], [-14, 19.5], [-10.4, 22.1], [14.8, 14.8], [47, 4.9], [47, -10.8], [-1, -10.8]];
export default tower({
  id: 'l-tower', name: 'L Tower and Meridian Hall', x: 859, z: -419, g: 1.7, foot: [ring(SAIL[0]), HALL, LOW], solid: [[ring(SAIL[0]), 200], [HALL, 17], [LOW, 12]],
  info: { built: '1960 (hall), 2016 (tower)', architect: 'Peter Dickinson (hall), Daniel Libeskind (tower)', height: 205, text: 'A 58-storey glass sail that bows out over the hall and sweeps back to a blade at the top. Meridian Hall, opened in 1960 as the O’Keefe Centre, keeps its long cantilevered canopy on Front Street.' },
  make(T) {
    const g = S.skin({ fh: 3.05, bay: 1.5, gl: 'blue', fr: 'ALU', rgb: 0xaeb8bf, win: [0, 0.2, 1, 1] }), side = S.condo({ fh: 3.05, bay: 1.5, gl: 'grey', fr: 'LGREY', rgb: 0xc9cccd, win: [0, 0.12, 1, 0.95] });
    for (let i = 0; i + 1 < SAIL.length; i++) T.loft((k) => k === 1 || k === 3 ? side : g, ring(SAIL[i]), ring(SAIL[i + 1]), SAIL[i][0], SAIL[i + 1][0]);
    T.cap(ring(SAIL[10]), 200); // the blade: side walls run up past the roof to a point on the south edge
    const pane = S.curtain({ fh: 3.05, bay: 1.5, gl: 'blue', fr: 'ALU' }), sN = ring(SAIL[10]); T.quad(pane, [-13.8, 200, 23.1], [14.8, 200, 14.8], [14.8, 203, 14.8], [-13.8, 205, 23.1]); T.quad(pane, [14.8, 200, 14.8], [-13.8, 200, 23.1], [-13.8, 205, 23.1], [14.8, 203, 14.8]);
    // white edge frames of the sail
    for (const s of [0, 1]) for (let i = 0; i + 1 < SAIL.length; i++) { const u = s ? 13.9 : -15.3, a = SAIL[i], b = SAIL[i + 1]; T.strut(0xe6e8e8, [u, a[0], a[1 + s] - 0.2], [u, b[0], b[1 + s] - 0.2], 0.9); }
    if (!T.far) { const E = T.edges(ring(SAIL[0])), ys = []; for (let y = 16; y < 176; y += 3.05) ys.push(y); const l = E.filter(e => Math.abs(e.dz) > 0.9); for (const e of l) T.stacks([{ e, s0: 11, s1: 17, d: 1.5 }, { e, s0: 20, s1: 25.5, d: 1.5 }], ys, { fh: 3.05, slab: 0xdfe1e0 }); }
    T.wall(S.lobby({ fh: 6, bay: 3 }), LOW, 0, 6, { skirt: true }).wall(S.curtain({ fh: 5, gl: 'grey' }), LOW, 6, 12).roof(LOW, 12, { style: S.plain(0xb5b8b8, 'metal_panel') });
    // Meridian Hall: limestone auditorium, stage tower, glazed Front Street foyer under a deep canopy
    const st = S.plain(0xcfc8b8, 'limestone'), aud = rect(4, -48, 52, -12), fly = rect(8, -24, 48, -7);
    T.wall(st, HALL, 0, 9.5, { skirt: true, cap: {} }).bands(0xb8b1a1, HALL, [9.1], 0.6, 0.2, 'limestone'); T.wall(st, aud, 9.5, 17, { cap: {} }).wall(S.plain(0xc4bdad, 'limestone'), fly, 9.5, 27.5, { cap: {} }).bands(0xada695, fly, [27], 0.7, 0.2, 'limestone');
    const front = { ax: 58.3, az: -68.9 }; const e = T.edge([-3.4, -66.2], [58.3, -68.9]), f = T.edge([58.3, -68.9], [-3.4, -66.2]);
    T.solid(0xd8d2c4, 'limestone').ebox(e.dx > 0 ? f : e, -2, f.L + 2, 6.6, 7.7, 0, 9.5, 0, 'kb'); T.solid(0xe9e2d0, 'limestone').quad(...[[-2, 0], [-2, 9.5], [f.L + 2, 9.5], [f.L + 2, 0]].map(([s, q]) => [f.ax + f.dx * s - f.dz * q, 6.6, f.az + f.dz * s + f.dx * q]).reverse());
    if (!T.far) { T.panel(S.lobby({ fh: 6, bay: 2.6, fr: 'BRONZE', rgb: 0x6b5a45 }), f, 4, f.L - 4, 0, 6.2, 0.12); for (let i = 0; i < 14; i++) T.G.mat(K.LAMP, 10, 5, 0, [255, 235, 200]).quad(...[[4 + i * 4.2, 7.5], [4 + i * 4.2, 8], [4.5 + i * 4.2, 8], [4.5 + i * 4.2, 7.5]].map(([s, q]) => [f.ax + f.dx * s - f.dz * q, 6.58, f.az + f.dz * s + f.dx * q]).reverse()); T.lamp(-13, 22, 205); }
  },
});
