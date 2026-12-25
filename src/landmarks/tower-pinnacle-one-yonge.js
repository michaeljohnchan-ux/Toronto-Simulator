// Pinnacle One Yonge: SkyTower (351.85 m, 106 storeys) and Prestige (65 storeys), plans and tapers sliced from the City of Toronto 2026 3D massing.
import { tower, S, rect, inset, outset, round, crect } from './_tower_kit.js';
const SKY = [[-11.4, -16.4], [-14.4, -5.2], [-13.7, 6.1], [-9.5, 16.8], [-2.4, 18.7], [2.4, 18.4], [8.9, 16.1], [12.1, 4.5], [11.4, -6.8], [7.2, -17.5], [0.1, -19.4], [-4.6, -19.1]];
const sc = (A) => { const k = Math.sqrt(A / 835); return SKY.map(([u, v]) => [(u + 0.7) * k - 0.4, (v + 0.3) * k]); };
const SPOD = [[-19.9, -15.2], [-19, 35.1], [-15.5, 37.8], [3.5, 35.1], [17.6, 33], [19.4, 29], [18.7, -33.6], [4.5, -33.2], [-9.7, -30.4], [-19.1, -18.5]];
const PPOD = [[27.4, -44.2], [32.3, 28.6], [33.8, 31.3], [37.1, 32.6], [95.2, 24.3], [96.2, 22.4], [98.5, 6.2], [95.7, -44.4]];
const PT = round([[49.2, -1.8], [52, 24.6], [81, 20.6], [77.6, -5.8]], 5.5, 4);
export default tower({
  id: 'pinnacle-one-yonge', name: 'SkyTower and Prestige at Pinnacle One Yonge', x: 972, z: -120, g: 1.5, near: 520, foot: [SPOD, PPOD], solid: [[SPOD, 30], [SKY, 351], [PPOD, 24], [PT, 217]],
  info: { built: '2022 (Prestige), 2026 (SkyTower)', architect: 'Hariri Pontarini Architects', height: 351.9, text: 'SkyTower is a slim twelve-sided glass tower at the foot of Yonge Street, with 106 storeys the tallest residential building in Canada and the first there past 100 floors.' },
  make(T) {
    const g1 = S.skin({ fh: 3.2, bay: 1.45, gl: 'silver', fr: 'ALU', rgb: 0xb9bfc3, win: [0, 0.22, 1, 1] }), g2 = S.skin({ fh: 3.2, bay: 1.45, gl: 'blue', fr: 'LGREY', rgb: 0xc4c9cc, win: [0, 0.22, 1, 1] }), mech = S.louvre({ rgb: 0x6f777c, fh: 4 });
    // SkyTower: twelve facets swell to the middle and draw in to the crown
    const L = [[27, 835], [62, 835], [112, 953], [118, 953], [200, 993], [236, 965], [242, 962], [300, 883], [343, 795]].map(([y, A]) => [y, sc(A)]);
    for (let i = 0; i + 1 < L.length; i++) { const [y0, A] = L[i], [y1, B] = L[i + 1], m = y1 - y0 < 7; T.loft((k) => m ? mech : k % 2 ? g1 : g2, A, B, y0, y1); }
    const top = sc(795); T.wall(S.lobby({ fh: 4.4, bay: 1.45, fr: 'ALU', rgb: 0xcfd3d6, win: [0, 0.03, 1, 0.97] }), top, 343, 351.8, { cap: {} }); T.wall(S.louvre(), inset(top, 5), 351.8, 353.5, { cap: {} });
    // silver blades down the twelve arrises
    for (let i = 0; i < 12; i++) for (let j = T.far ? 9 : 0; j + 1 < L.length; j++) { const a = L[j][1][i], b = L[j + 1][1][i], o = (p) => { const l = Math.hypot(...p); return [p[0] * (1 + 0.12 / l), p[1] * (1 + 0.12 / l)]; }, p = o(a), q = o(b); T.strut(0xd4d8da, [p[0], L[j][0], p[1]], [q[0], L[j + 1][0], q[1]], 0.5); }
    // podiums
    const pg = S.curtain({ fh: 4.4, bay: 1.6, gl: 'bluegreen', fr: 'LGREY', rgb: 0xaab0b3 }), sh = S.shop({ fh: 6, bay: 6.2, rgb: 0x4b4f52, fr: 'ALU' });
    T.wall(sh, SPOD, 0, 6, { skirt: true }).wall(pg, SPOD, 6, 27, {}).roof(SPOD, 27, { style: S.plain(0xb9bdbf, 'metal_panel') }).bands(0xd2d5d6, SPOD, [6, 14.8, 26], 0.8, 0.5);
    T.wall(sh, PPOD, 0, 6, { skirt: true }).wall(pg, PPOD, 6, 20, {}).roof(PPOD, 20, { style: S.plain(0xb9bdbf, 'metal_panel') }).bands(0xd2d5d6, PPOD, [6, 19.4], 0.8, 0.6);
    // Prestige: rounded plate wrapped in balconies that swell and shrink in groups of floors
    const wall = S.condo({ fh: 2.98, gl: 'bluegreen', fr: 'GREY' }), core = inset(PT, 1.7), n = 63; if (!T.far) T.wall(wall, core, 20, 20 + n * 2.98);
    T.balconies((i) => outset(core, 0.75 + 0.95 * Math.pow(0.5 + 0.5 * Math.sin(i * 0.52), 0.7)), core, { y0: 23, fh: 2.98, n: n - 1, slab: 0xe9e9e6, far: 6, farN: 12 }); T.wall(mech, core, 20 + n * 2.98, 215, { cap: {} }); T.wall(S.louvre(), inset(core, 6), 215, 219, { cap: {} });
    if (!T.far) { T.lamp(0, 0, 353.5); T.lamp(65, 9, 219); T.canopy(T.edges(SPOD)[3], 2, 12, 4.8, 3); }
  },
});
