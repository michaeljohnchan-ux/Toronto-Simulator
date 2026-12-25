// E Condos at Yonge and Eglinton: North tower (58 storeys, 195 m) with its cantilevered pool box, and South tower (38 storeys). From the City of Toronto 3D massing.
import { tower, S, rect, inset, outset, turn, shift } from './_tower_kit.js';
const N = [[-16.4, -17.8], [-19.9, 12.9], [10.1, 16.4], [13.6, -14.3]], CN = [[-15.3, -16.2], [-18.5, 11.5], [9, 14.7], [12.2, -13]], PN = [[-19.8, -31.5], [-20.6, 20], [20.2, 20.8], [26, -31]];
const P2 = [[-6.1, -21.1], [-6.3, 14], [16.3, 15.6], [17.9, -17.8], [9.9, -21]], PP = [[-14.5, -25.2], [-15.7, 25.6], [8.1, 25.7], [16.3, 14.1], [16.4, -25.4]], D2 = [58.7, -92.8]; // offset of the south tower in this frame
const mv = (P) => shift(P, D2[0], D2[1]);
const north = tower({
  id: 'e-condos', name: 'E Condos', x: -1020, z: -7164, g: 87.6, foot: [PN], solid: [[PN, 21], [N, 195]],
  info: { built: '2019', architect: 'Rosario Varacalli', height: 195, text: 'Fifty-eight storeys over the Eglinton subway entrance. Halfway up, a glass swimming pool box slides out of the tower and hangs over the street.' },
  make(T) {
    T.podium(PN, 15, { up: S.curtain({ fh: 5, gl: 'grey', fr: 'BLACK' }), c: 0x35383a }).wall(S.curtain({ fh: 4, gl: 'dark', fr: 'BLACK' }), CN, 15, 27);
    const fh = 2.95, half = 21; for (const [y0, k] of [[27, half], [27 + half * fh + 6, 31]]) { if (!T.far) T.wall(S.condo({ fh, gl: 'grey', fr: 'BLACK', rgb: 0x3c4042 }), CN, y0, y0 + k * fh); T.balconies(N, CN, { y0, fh, n: k, slab: 0xf0f0ed, t: 0.28, glass: [150, 162, 168], wall: [168, 174, 176], gl: 'dark' });
      // black-and-white boxes staggered over the balconies
      if (!T.far) T.edges(N).forEach((e, q) => { for (let i = 0; i < k; i += 2) { const s = ((i / 2 + q) % 3) * 9 + 3; T.solid(i % 4 ? 0xf0f0ed : 0x24272a).ebox(e, s, s + 4.2, y0 + i * fh, y0 + i * fh + fh, -0.3, 0.12, 0, 'kb'); } }); }
    const yp = 27 + half * fh; T.wall(S.curtain({ fh: 6, bay: 1.5, gl: 'dark', fr: 'BLACK' }), CN, yp, yp + 6); T.wall(S.lobby({ fh: 6, bay: 2.5, gl: 'clear', fr: 'WHITE', win: [0, 0.04, 1, 0.92] }), [[-7, 10], [-8.6, 24], [2.4, 25.3], [4, 11.4]], yp, yp + 5.6, { cap: {}, floor: true });
    T.wall(S.louvre({ rgb: 0x2f3235 }), inset(CN, 2), yp + 6 + 31 * fh, 195, { cap: {} }).lamp(-3, 0, 195);
  },
});
const south = tower({
  id: 'e-condos-south', name: 'E Condos South', x: -951, z: -7240, g: 89.2, foot: [PP], solid: [[PP, 21], [P2, 158]], info: { built: '2019', architect: 'Rosario Varacalli', height: 158, text: 'The 38-storey companion to the taller E Condos tower.' },
  make(T) { T.podium(PP, 18, { up: S.curtain({ fh: 4.4, gl: 'grey', fr: 'BLACK' }), c: 0x35383a }); T.shaft(P2, { y0: 18, h: 158, d: 1.6, slab: 0xf0f0ed, glass: [150, 162, 168], farWall: [172, 178, 180], wall: S.condo({ gl: 'grey', fr: 'BLACK', rgb: 0x3c4042 }), guardEdge: (k, i) => (k * 2 + (i >> 1)) % 5 }); },
});
export default [north, south];
