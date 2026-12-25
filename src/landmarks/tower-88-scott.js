// 88 Scott (Page + Steele / IBI, 197 m): a stepped tower rising from the limestone front of the 1949 Perkins Building. From the City of Toronto 3D massing.
import { tower, S, inset } from './_tower_kit.js';
const POD = [[-37.1, 6.3], [-36.8, 25.8], [0.1, 28.6], [26.1, 28.1], [25.8, 13.4], [20.9, 13.5], [20.1, -30.9], [-6.1, -30.4], [-4.1, 5.7]], A = [[-4.4, -18.5], [-3.7, 20.4], [8.2, 20.4], [19, 20], [18.7, 7.5], [17.3, 4.6], [17.1, -6.4], [20, -6.5], [19.6, -20.4], [6.3, -20.3]], B = [[-3, -13.7], [-4, 4.8], [-2.4, 15.5], [-1, 20], [11.2, 20.1], [16.2, 18.7], [17.5, 15.1], [18.7, 3.4], [17, -14.1], [15.5, -17.5], [3.3, -18.7]], C = [[-1.5, -7.1], [-2.4, 15.5], [0.3, 17.6], [4, 20.3], [11.2, 20.1], [14.8, 17.3], [17.5, 15.1], [15.7, -7.4], [3.5, -8.5]], D = [[0.1, 1.6], [0.3, 17.6], [4, 20.3], [11.2, 20.1], [14.8, 17.3], [14.6, 1.6]];
export default tower({
  id: '88-scott', name: '88 Scott', x: 831, z: -662, g: 6.8, foot: [POD], solid: [[POD, 23], [A, 113], [B, 176], [D, 197]],
  info: { built: '2017', architect: 'Page + Steele / IBI Group', height: 197, text: 'A modern take on the stepped skyscraper, rising behind the limestone facades of the mid-century Perkins Building.' },
  make(T) {
    const st = 0xcbbfa8, g = S.condo({ fh: 3, bay: 1.5, gl: 'grey', fr: 'GREY', rgb: 0xd9d6ce }), c = S.curtain({ fh: 3, bay: 1.5, gl: 'blue', fr: 'LGREY' });
    T.wall(S.punched({ fh: 4.4, bay: 2.8, layer: 'limestone', rgb: st, win: [0.24, 0.16, 0.76, 0.84], flags: 0 }), POD, 0, 22, { skirt: true }).roof(POD, 22, { style: S.plain(st, 'limestone') }).bands(st, POD, [5, 21.2], 0.7, 0.3, 'limestone');
    for (const [P, a, b, s] of [[A, 22, 112, g], [B, 112, 175, g], [C, 175, 187, c], [D, 187, 197, c]]) { T.wall(s, P, a, b, { cap: {} }).bands(0xe6e2d8, P, [b - 0.2], 1, 0.4); for (const e of T.edges(P)) if (e.L > 9) for (const s of T.far ? [0.4, e.L - 0.4] : [0.4, e.L / 3, e.L * 2 / 3, e.L - 0.4]) T.solid(0xe6e2d8).ebox(e, s - 0.35, s + 0.35, a, b + 1.2, 0, 0.45, 0, 'kb'); }
    const ys = []; for (let y = 28; y < 108; y += 3) ys.push(y); T.stacks(T.edges(A).filter(e => e.L > 12).map(e => ({ e, s0: e.L / 3 + 0.5, s1: e.L * 2 / 3 - 0.5, d: 1.5 })), ys, { fh: 3, slab: 0xeceae3 }); T.lamp(7, 10, 197);
  },
});
