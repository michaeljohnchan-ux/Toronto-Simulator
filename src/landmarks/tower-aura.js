// Aura at College Park (271.6 m, 79 storeys): plans at each setback and the two sail-like crown screens measured in the City of Toronto 3D massing.
import { tower, S, rect, inset, lerpRing, simp } from './_tower_kit.js';
const POD = [[-61.7, -1.6], [-61.3, 36.8], [-37.1, 39.8], [35.5, 39.4], [34, -12.1], [31.6, -12.1], [33.6, -24.2], [-25.5, -24.2], [-25.3, -5.9], [-59.8, -5.5]];
const MIDP = [[-13.2, -19.7], [-12.9, 11.4], [-11.1, 11.4], [-11.1, 21], [-1.9, 21], [-1.9, 23.2], [9.6, 23.1], [12.2, 20.7], [20.1, 20.7], [26.8, -20.2], [8.4, -20.9], [8.4, -22.1], [2.6, -22]];
const LENSW = [[2.5, -22], [-3.8, -14.9], [-6.8, -9.4], [-8.9, -3.5], [-9.8, 2.9], [-9.5, 9.3], [-8.4, 14.6], [-6.9, 18.7]], S1 = [[-1.9, 18.7], [-1.9, 23.2]];
const LENSE = [[9.6, 23.1], [13, 19.6], [15.8, 15.9], [18.8, 10.3], [20.6, 4.6], [21.3, -2], [21.3, -7.5], [20.1, -13.2], [17.9, -18.8]], LENS = [...LENSW, ...S1, ...LENSE, [8.5, -18.7], [8.4, -22.1]];
const MIX = [...LENSW, ...S1, [9.6, 23.1], [12.1, 20.5], [12.1, 18.5], [14.4, 18.5], [14.4, 20.8], [20.1, 20.7], [26.8, -20.2], [10.9, -20], [8.5, -18.7], [8.4, -22.1]];
export default tower({
  id: 'aura', name: 'Aura at College Park', x: 300, z: -1875, g: 21.5, foot: [POD], solid: [[POD, 27], [MIDP, 145], [LENS, 271]],
  info: { built: '2014', architect: 'Graziani + Corazza Architects', height: 271.6, text: 'At 79 storeys Aura was the tallest residential building in Canada when it opened. Its square lower tower gives way in steps to a slender lens of curved glass.' },
  make(T) {
    const lo = S.condo({ fh: 2.95, bay: 1.3, gl: 'bluegreen', fr: 'LGREY', rgb: 0xc3c7c8, win: [0, 0.2, 1, 0.95] }), hi = S.skin({ fh: 2.95, bay: 1.3, gl: 'blue', fr: 'LGREY', rgb: 0xbfc6ca, win: [0, 0.25, 1, 1] }), stone = S.punched({ fh: 5, bay: 3.4, gl: 'grey', rgb: 0xc7c0b1, flags: 0, win: [0.12, 0.12, 0.88, 0.88] });
    T.wall(S.shop({ fh: 5.6, bay: 6 }), POD, 0, 5.6, { skirt: true }).wall(stone, POD, 5.6, 25.6).bands(0xd2ccbf, POD, [5.4, 25.2], 0.8, 0.35, 'limestone').roof(POD, 26, { style: S.plain(0xc7c0b1, 'limestone') });
    T.wall(S.curtain({ fh: 5, gl: 'bluegreen' }), MIDP, 26, 36).wall(lo, MIDP, 36, 145, { cap: {} }); T.wall((i, e) => MIX[i] && i >= 7 && i < 18 ? lo : hi, MIX, 145, 176, { cap: {} }); T.wall(hi, LENS, 176, 251, { cap: {} });
    // projecting slab lines + corner balconies of the lower tower
    if (!T.far) { const ys = []; for (let y = 39; y < 145; y += 5.9) ys.push(y); T.bands(0xdadcdb, MIDP, ys, 0.25, 0.3); const zs = []; for (let y = 148; y < 251; y += 5.9) zs.push(y); T.bands(0xd3d8da, LENS, zs, 0.2, 0.18);
      const B = []; for (let y = 39; y < 173; y += 2.95) B.push(y); T.stacks([{ e: [[-12.9, 11.4], [-13.2, -19.7]], s0: 1, s1: 9, d: 1.5, skip: i => i > 34 }, { e: [[-12.9, 11.4], [-13.2, -19.7]], s0: 20, s1: 28, d: 1.5, skip: i => i > 34 }, { e: [[20.1, 20.7], [26.8, -20.2]], s0: 2, s1: 11, d: 1.5 }, { e: [[20.1, 20.7], [26.8, -20.2]], s0: 29, s1: 38, d: 1.5 }].map(b => ({ ...b, e: b.e[0][0] < 0 ? [b.e[1], b.e[0]] : [b.e[1], b.e[0]] })), B, { guard: 'glass' }); }
    // crown: west screen sweeps down to the south, east screen up to it
    const scr = S.curtain({ fh: 2.95, bay: 1.3, gl: 'blue', fr: 'LGREY', win: [0, 0.1, 1, 1] }), wing = (P, f) => { for (let i = 0; i + 1 < P.length; i++) { const a = P[i], b = P[i + 1]; for (const [p, q] of [[a, b], [b, a]]) T.quad(scr, [q[0], 251, q[1]], [p[0], 251, p[1]], [p[0], f(p), p[1]], [q[0], f(q), q[1]]); } };
    wing([...LENSW, S1[0]], ([u, v]) => 263.6 - Math.max(0, (v + 22) / 41) * 12.2 + 1.5 * Math.sin((v + 22) / 41 * -3.14)); wing([S1[1], ...LENSE, [8.5, -18.7]], ([u, v]) => { const t = Math.max(0, (v + 19) / 42); return 259.5 + 12 * t * t; });
    T.wall(S.louvre(), [[-4, -8], [-4, 14], [12, 14], [14, -8]], 251, 258, { cap: {} });
    if (!T.far) { T.lamp(9, 22, 271.5); T.canopy(T.edges(POD)[2], 20, 32, 4.6, 3); }
  },
});
