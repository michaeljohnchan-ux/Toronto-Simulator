// Sugar Wharf Condominiums phase 1: two towers measured in the 1 m lidar (229 m and 219 m above grade).
import { tower, S, rect, inset, outset, divide } from './_tower_kit.js';
const A = [[-44.5, -32], [-43.5, 2.6], [-16.5, 2.6], [-9.5, -4], [-5.5, -15], [-5.5, -31.5]], B = [[1, 13.5], [-2.2, 28], [-1.6, 40], [34.5, 39.6], [34.6, 5.2], [15, 4.6]], POD = [[-46.5, -35], [-46, 6], [-37, 6], [-36.5, 21.5], [-45, 22], [-45, 42], [37, 41], [36, 4], [16, 3], [-14, 3], [-8, -8], [-4, -34]];
export default tower({
  id: 'sugar-wharf', name: 'Sugar Wharf', x: 1257, z: -268, g: 1.7, foot: [POD, rect(-46, -34, 37, 42)], solid: [[POD, 20], [A, 229], [B, 219]],
  info: { built: '2022', architect: 'architectsAlliance', height: 229, text: 'Two towers of 70 and 64 storeys on the former LCBO lands beside the Redpath Sugar refinery, with a school in the podium.' },
  make(T) {
    T.podium(POD, 20, { up: S.punched({ layer: 'brick_brown', rgb: 0x5b4a42, fh: 4.4, bay: 3.4, win: [0.12, 0.12, 0.88, 0.9], fr: 'BLACK', flags: 0 }), c: 0x4e4541 });
    for (const [P, h, k0] of [[A, 229, 0], [B, 219, 3]]) { const core = divide(inset(P, 1.8), T.far ? 14 : 7), o = divide(P, 1), out = outset(core, 1.8); T.shaft(core, { y0: 20, h, d: 0, wall: S.condo({ gl: 'grey', fr: 'BLACK', rgb: 0xd0d1ce }), mc: 0x55595c, mi: 1 }); const N = core.length, n = Math.floor((h - 10 - 23) / 2.95);
      T.balconies((i) => core.map((p, k) => { const q = ((k + (i / 6 | 0) + k0) % 4) < 2 ? 1 : 0.55; return [p[0] + (out[k][0] - p[0]) * q, p[1] + (out[k][1] - p[1]) * q]; }), core, { y0: 23, n, slab: 0xeeeeea, glass: [206, 220, 222], far: 12, farN: 12 }); }
  },
});
