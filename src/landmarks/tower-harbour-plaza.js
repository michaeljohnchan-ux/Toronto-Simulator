// Harbour Plaza Residences (224 m, 234 m) and One York (Sun Life), 157 m: plans from the City of Toronto 3D massing.
import { tower, S, K, inset, outset, divide } from './_tower_kit.js';
const P1 = [[-6.9, -24.5], [-1.6, 5.6], [19.2, -1.7], [21.2, -10.6], [17.2, -33]], P2 = [[41.4, -9.8], [39.7, -2.1], [43.4, 18.9], [68.2, 14.6], [62.6, -17.2]], OF = [[-80.9, 0.7], [-73.5, 42.5], [-17.3, 32.5], [-24.7, -9.2]];
const POD = [[-79.8, 3.7], [-78.9, 40.2], [-10.3, 31.4], [78.4, 15.1], [67.3, -47.7], [19.2, -35.3], [-75.7, -1.9]];
export default tower({
  id: 'harbour-plaza', name: 'Harbour Plaza and One York', x: 595, z: 81, g: 1.4, near: 500, foot: [POD, OF], solid: [[POD, 24], [P1, 224], [P2, 234], [OF, 157]],
  info: { built: '2016–2017', architect: 'architectsAlliance / Sweeny &Co', height: 234, text: 'Two condominium towers with wave-edged white balconies and the One York office block, joined to Union Station by the indoor PATH walkway.' },
  make(T) {
    const pg = S.curtain({ fh: 5, bay: 1.6, gl: 'grey', fr: 'LGREY', rgb: 0xb2b7b9 }); T.wall(S.shop({ fh: 6.5, bay: 6 }), POD, 0, 6.5, { skirt: true }).wall(pg, POD, 6.5, 23.5).roof(POD, 23.5, { style: S.plain(0xc3c6c6, 'metal_panel') }).bands(0xd5d8d8, POD, [6.2, 14.6, 23], 0.8, 0.5);
    [[P1, 224, 0], [P2, 233.5, 2]].forEach(([P, h, ph]) => { const fh = 2.95, y0 = 26.5, n = Math.floor((h - 9 - y0) / fh), base = divide(P, T.far ? 9 : 5), out = outset(base, 1), N = base.length; if (!T.far) T.wall(S.condo({ fh, bay: 1.4, gl: 'bluegreen', fr: 'GREY' }), P, 23.5, y0 + n * fh);
      const at = (i) => base.map((p, k) => { const d = 1.45 + 0.75 * Math.sin(k / N * Math.PI * 6 + ph) * (Math.floor(i / 9) % 2 ? -1 : 1); return [p[0] + (out[k][0] - p[0]) * d, p[1] + (out[k][1] - p[1]) * d]; });
      T.balconies(at, base, { y0, fh, n, slab: 0xeeeeea, far: 9, farN: 16, glass: [216, 230, 230], wall: [218, 224, 223] }); const y = y0 + n * fh; T.wall(S.louvre({ rgb: 0xa9afb1 }), inset(P, 1.2), y, h - 0.5).wall(S.curtain({ fh: 9, gl: 'silver' }), inset(P, 0.4), h - 5, h, { cap: {} }).bands(0xeeeeea, P, [h - 5.4, h - 0.5], 0.6, 0.6); T.lamp((P[0][0] + P[2][0]) / 2, -8, h); });
    // One York: long glass slab, a sun-shade blade at every floor and saw-tooth west face
    const og = S.curtain({ fh: 4.05, bay: 1.5, gl: 'blue', fr: 'ALU', rgb: 0xaab4ba, win: [0, 0.22, 1, 1] }); T.wall(og, OF, 23.5, 143, { cap: {} }).wall(og, inset(OF, 5), 143, 149).wall(S.louvre(), inset(OF, 5), 149, 157, { cap: {} });
    const ys = []; for (let y = 28; y < 143; y += T.far ? 16.2 : 4.05) ys.push(y); T.bands(0xd3d8da, OF, ys, 0.18, 0.45); T.fins(0xc5cbce, OF, 24, 143, 4.5, 0.3, 0.1);
    if (!T.far) T.canopy(T.edges(POD)[0], 8, 20, 5, 3);
  },
});
