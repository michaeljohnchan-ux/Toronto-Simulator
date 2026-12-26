// Concord Sky (Kohn Pedersen Fox, 85 storeys): the north side leans back as it rises, then the crown is sheared to a blade. From the City of Toronto 3D massing.
import { tower, S, inset } from './_tower_kit.js';
const POD = [[-20.1, -46.6], [-18.4, 9.6], [-17.4, 46.8], [19.5, 45.7], [19.8, -47.1]], M = [[-18, -42], [-17, 44], [18, 43], [17.8, -42]], R = (v) => [[-8.7, v], [-7, 34.1], [6.7, 34], [13.5, 35.2], [12.1, v + 11], [10.3, v - 0.5]];
export default tower({
  id: 'concord-sky', name: 'Concord Sky', x: 411, z: -1796, g: -2.3, foot: [POD], solid: [[POD, 38], [R(-37), 190], [R(-24), 312]],
  info: { built: 'under construction (2026)', architect: 'Kohn Pedersen Fox', height: 312, text: 'One of the tallest residential towers in Canada, tapering back from Gerrard Street to a sheared glass blade. Shown complete, as in the City of Toronto planning model.' },
  make(T) {
    const g = S.skin({ fh: 3.1, bay: 1.5, gl: 'silver', fr: 'LGREY', rgb: 0xb9c3c8, win: [0, 0.16, 1, 1] }), w = S.condo({ fh: 3.1, bay: 1.5, gl: 'grey', fr: 'LGREY', rgb: 0xdfe2e2 });
    T.podium(POD, 36, { up: S.curtain({ fh: 4.4, bay: 1.7, gl: 'grey', fr: 'LGREY' }), c: 0xd6d9da, gf: 8 }).wall(g, M, 36, 64, { cap: {} });
    const s = (k) => k === 0 || k === 3 ? w : g; T.loft(s, R(-39), R(-23.5), 64, 240, {}); T.loft(s, R(-23.5), R(-20), 240, 266);
    const C = R(-20); T.loft(g, C, C, 266, (u, v) => 277 + Math.max(0, v + 20) * 0.63).cap(C, 266); T.wall(S.louvre(), inset(C, 3), 266, 276, { cap: {} });
    T.bands(0xe9edee, R(-38), [64], 1, 0.6); const A = R(-39), B = R(-20); for (const k of [0, 1, 3, 5]) T.strut(0xe6eaeb, [A[k][0], 64, A[k][1]], [B[k][0], 266, B[k][1]], 0.7);
    const ys = []; for (let y = 70; y < 232; y += 3.1) ys.push(y); for (const e of T.edges(R(-20))) if (e.L > 40) T.stacks([{ e, s0: e.L * 0.18, s1: e.L * 0.36, d: 1.5 }, { e, s0: e.L * 0.58, s1: e.L * 0.76, d: 1.5 }], ys, { fh: 3.1, slab: 0xf0f0ed }); T.lamp(3, 33, 311);
  },
});
