// The Selby (bKL, 164 m) at Sherbourne and Selby, a brick-clad rental tower beside a restored Victorian mansion. From the City of Toronto 3D massing.
import { tower, S, rect } from './_tower_kit.js';
const P = [[-26.9, -12.4], [-26.5, 6], [11.7, 5.3], [11.6, -0.4], [22.9, -0.7], [22.6, -13.4]], G = [[-34.5, -11.7], [-34.1, 6.5], [11.8, 5.6], [11.4, -13.4]], H = rect(23, -11.5, 36.3, 2);
export default tower({
  id: 'the-selby', name: 'The Selby', x: 747, z: -3187, g: 40.2, foot: [G, P, H], solid: [[G, 11], [P, 164], [H, 10]],
  info: { built: '1883 / 2018', architect: 'bKL Architecture', height: 164, text: 'Fifty storeys of brick-toned walls and tall window bays, with a Victorian Gooderham family mansion kept at the foot.' },
  make(T) {
    const br = S.punched({ fh: 3.05, bay: 3.1, layer: 'brick_red', rgb: 0x8a5646, gl: 'grey', fr: 'BLACK', win: [0.16, 0.12, 0.84, 0.92], flags: 0 }), g = S.curtain({ fh: 3.05, bay: 1.5, gl: 'grey', fr: 'BLACK', rgb: 0x45484a }); T.podium(G, 11, { up: br, c: 0x7c4c3e, layer: 'brick_red' });
    T.wall((i, e) => e.L > 15 ? br : g, P, 0, 156, { skirt: true, cap: {} }).wall(S.louvre({ rgb: 0x54575a }), [[-20, -9.5], [-20, 3], [18, 2], [18, -10]], 156, 164, { cap: {} }).bands(0x6f4335, P, [11, 40.4, 70.9, 101.4, 131.9, 155.6], 0.9, 0.35, 'brick_red');
    T.wall(S.punched({ fh: 4, bay: 2.6, layer: 'brick_red', rgb: 0x93493a, win: [0.28, 0.2, 0.72, 0.8], flags: 0 }), H, -1, 8.4); const q = 0x4b4f55; T.obox ? 0 : 0; const top = [[27, -8], [27, -1.5], [32.5, -1.5], [32.5, -8]], b = [[22.6, -11.9], [22.6, 2.4], [36.7, 2.4], [36.7, -11.9]]; T.loft(S.plain(q, 'roof_slate'), b, top, 8.4, 12.6).cap(top, 12.6); T.box(0x93493a, 24, -10.5, 25.6, -8.9, 8, 15, 'brick_red').box(0x93493a, 33.8, -0.6, 35.2, 0.8, 8, 15, 'brick_red').lamp(-2, -4, 164);
  },
});
