// First Canadian Place (1975, 298 m) with its podium and the Exchange Tower (2 First Canadian Place). Plans and heights: City 3D Massing 2026, 1 m lidar.
import { fin, S, K, F, rect, inset, outset, fix, plaza, doors, planter, bench, beacons, mast, crect } from './_fin_kit.js';
// centre bay faces and the four notched corners
const C0 = [[-29.1, -22.9], [-24.5, -22.9], [-24.5, -27.5], [24.5, -27.5], [24.5, -22.9], [29.1, -22.9], [29.1, 22.9], [24.5, 22.9], [24.5, 27.5], [-24.5, 27.5], [-24.5, 22.9], [-29.1, 22.9]];
const EX = [[-154.9, -37.2], [-145.6, -37.2], [-145.6, -53], [-114.3, -53], [-114.3, -37.2], [-105.1, -37.2], [-105.1, -8.8], [-114.3, -8.8], [-114.3, 7], [-145.6, 7], [-145.6, -8.8], [-154.9, -8.8]].map(([u, v]) => [u, v + 23]);
const EAST = [[44.3, -27.6], [96.6, -27.6], [96.6, 35], [44.3, 35]];
const POD = [[-93, -38.3], [-60.4, -38.3], [-60.4, -31.3], [44.3, -31.3], [44.3, 28.4], [-55.4, 28.4], [-55.4, -6], [-93, -6]];
const WHITE = 0xe9e9e6, G = 9.4;
const main = S.curtain({ fh: 3.78, bay: 1.53, win: [.09, .43, .91, .97], rgb: WHITE, solid: true, gl: 'dark', fr: 'WHITE', layer: 'metal_panel', seed: 11 });
const corner = S.curtain({ fh: 3.78, bay: 1.53, win: [0, .3, 1, 1], rgb: 0x4a3f36, gl: 'bronze', fr: 'BRONZE', seed: 13 });
const lob = S.lobby({ fh: 9.4, bay: 3.06, gl: 'clear', fr: 'LGREY', rgb: 0xdedcd6 });
const podW = S.curtain({ fh: 4.2, bay: 3.06, win: [.03, .2, .97, .96], rgb: 0xeeeeea, solid: true, gl: 'grey', fr: 'WHITE', seed: 21 });
export default fin({
  id: 'first-canadian-place', name: 'First Canadian Place', x: 419.2, z: -697, seed: 3,
  foot: [C0, POD, EAST, EX], solid: [[C0, 294], [POD, 20], [EAST, 26], [EX, 160]],
  info: { built: '1975', architect: 'Bregman + Hamann with Edward Durell Stone', height: 298, text: 'Canada’s tallest office tower: 72 storeys. Its Carrara marble skin was replaced by white fritted glass between 2009 and 2012.' },
  signs: [{ t: 'BMO', u: -14, v: 27.9, y: 288.6, h: 6.4, face: 'S', color: 0xf4f7ff }, { t: 'BMO', u: 14, v: -27.9, y: 288.6, h: 6.4, face: 'N', color: 0xf4f7ff }, { t: 'BMO', u: 29.5, v: -10, y: 288.6, h: 6.4, face: 'E', color: 0xf4f7ff }, { t: 'BMO', u: -29.5, v: 10, y: 288.6, h: 6.4, face: 'W', color: 0xf4f7ff },
    { t: 'FIRST CANADIAN PLACE', u: 0, v: 27.75, y: 17.6, h: .7, face: 'S', color: 0xffffff }, { t: 'BANK OF MONTREAL', u: 70, v: 35.15, y: 21.5, h: 1, face: 'S', color: 0xffffff }, { t: 'THE EXCHANGE TOWER', u: -130, v: 30.2, y: 16.5, h: .7, face: 'S', color: 0xffffff }],
  lights: [[-16, 32, 14, 60, 22], [0, 32, 14, 60, 22], [16, 32, 14, 60, 22], [58, 39, 14, 60, 22], [84, 39, 14, 60, 22], [100, 10, 14, 50, 20], [-40, 32, 13, 50, 20], [-130, 34, 14, 50, 20], [-159, 0, 14, 45, 20]],
  make(T) {
    const E = (i) => (i === 2 || i === 5 || i === 8 || i === 11) ? main : corner, f = (h) => (i) => E(i) === main ? S.louvre({ fh: h, bay: 1.53, rgb: WHITE }) : corner;
    // tower: lobby, shaft, two-storey mechanical bands, blank crown that carries the sign
    T.wall((i) => E(i) === main ? lob : S.lobby({ fh: 9.4, bay: 2.3, gl: 'bronze', fr: 'BRONZE' }), C0, 4, G); T.wall((i) => E(i) === main ? lob : corner, C0, G, 21.4);
    T.wall(E, C0, 21.4, 157); T.wall(f(3.4), C0, 157, 163.8); T.wall(E, C0, 163.8, 279.6);
    T.wall((i) => E(i) === main ? S.plain(WHITE, 'metal_panel') : corner, C0, 279.6, 294); T.cap(C0, 293, { c: 0x9a9a96 });
    // the 9.2 m structural module reads as slightly broader white piers
    T.edges(C0).forEach((e, i) => { if (E(i) !== main) return; const n = i === 5 || i === 11 ? 5 : 5, G2 = T.solid(WHITE, 'metal_panel'); for (let k = 0; k <= n; k++) { const s = Math.min(e.L - .45, Math.max(.45, e.L * k / n)); G2.ebox(e, s - .45, s + .45, 21.4, 294, 0, .16, 0, 'kbt'); } });
    const pl = rect(-14.9, -13.9, 14.9, 13.9); T.wall(S.louvre({ fh: 3, rgb: 0xb9bab8 }), pl, 293, 297.4); T.cap(pl, 297.4, { c: 0x8d8d8a });
    for (const [u, v, h, r] of [[-8, -6, 355, .75], [8, 5, 341, .6], [-9, 7, 318, .3], [7, -8, 322, .3], [0, 0, 312, .25]]) mast(T, u, v, 297.4, h, r, 0xe6e6e4, h > 330);
    if (!T.far) { for (const [u, v] of [[-20, 18], [19, -18], [21, 15], [-21, -14]]) { T.column(0xe4e4e2, u, v, 293, 296, .12); T.column(0xf0f0ee, u, v, 295.6, 296.6, 1.1, 'metal_panel', 12, 1.3); } }
    beacons(T, C0.filter((_, i) => i % 3 === 0), 294);
    // podium: white glass boxes over a glazed ground floor
    T.wall(S.lobby({ fh: 6, bay: 3.06, gl: 'clear', fr: 'LGREY', rgb: 0xe5e5e1 }), POD, 5, 13.6); T.wall(podW, outset(POD, .5), 13.6, 20, { cap: true });
    T.wall(S.shop({ fh: 6, bay: 5.2, rgb: 0xdfdfda, fr: 'LGREY' }), EAST, 5, 13.6); T.wall(podW, outset(EAST, .7), 13.6, 26, { cap: { c: 0x98a08a } }); T.soffit(outset(EAST, .7), 13.6);
    if (!T.far) { T.fins(0xf2f2ee, outset(EAST, .7), 13.6, 26, 3.06, .3, .16); T.fins(0xf2f2ee, outset(POD, .5), 13.6, 20, 3.06, .25, .14); T.units(EAST, 26, 4); }
    // Exchange Tower: brown-bronze reflective glass, same cruciform idea, half the height
    const ex = S.curtain({ fh: 3.75, bay: 1.5, win: [0, .34, 1, 1], rgb: 0x4b4038, gl: 'bronze', fr: 'BRONZE', seed: 33 });
    T.wall(S.lobby({ fh: 8, bay: 3, gl: 'bronze', fr: 'BRONZE', rgb: 0x5b5148 }), EX, 5, 19); T.wall(ex, EX, 19, 153); T.cap(EX, 153); T.fins(0x5d4c3f, EX, 19, 153, 3, .28, .16); const ep = rect(-138, -42, -122, 2).map(([u, v]) => [u, v + 23]); T.wall(S.louvre({ rgb: 0x5a5048 }), ep, 153, 161); T.cap(ep, 161); beacons(T, ep, 161);
    // King Street edge
    if (!T.far) {
      plaza(T, rect(-55, 28.6, 44, 36), G + .12, 0xa9a7a2); doors(T, 0, 27.7, 'S', G + .1, 5, 0x9a9da0); doors(T, 70, 35, 'S', G, 3, 0x9a9da0); doors(T, -130, 30, 'S', G, 3, 0x3d332c);
      T.canopy(T.edge([-12, 27.5], [12, 27.5]), 0, 24, 14.2, 4.2, 0xe8e8e4, .4);
      for (const u of [-44, -30, 30, 40]) { planter(T, u - 3, 31, u + 3, 33.4, G + .12); bench(T, u, 34.6, G + .12, 3); }
    }
  },
});
