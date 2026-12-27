// Toronto-Dominion Centre (Mies van der Rohe with John B. Parkin and Bregman + Hamann, 1967-91): four black towers, the banking pavilion, the granite plaza and Joe Fafard's "The Pasture".
// Plus 222 Bay with the 1937 Toronto Stock Exchange (Design Exchange) under it. Plans and heights: City 3D Massing 2026, 1 m lidar.
import { fin, S, K, F, rect, crect, inset, outset, plaza, doors, planter, bench, beacons } from './_fin_kit.js';
const BLK = 0x1d1c1b, G = 9.45, CX = 472.6, CZ = -559.4;
const steel = S.curtain({ fh: 3.66, bay: 1.524, win: [0, .27, 1, .97], rgb: BLK, solid: true, gl: 'bronze', fr: 'BLACK', layer: 'metal_panel', seed: 7 });
const lobby = S.lobby({ fh: 8, bay: 3.05, win: [0, .01, 1, .99], rgb: 0xcbb994, layer: 'limestone', gl: 'clear', fr: 'BLACK' });
const vent = S.louvre({ fh: 3.8, bay: 1.524, rgb: 0x201f1e });
/** one Miesian slab: recessed glass lobby on perimeter columns, I-beam mullions up the shaft, louvred plant floors at the crown */
function slab(T, hu, hv, y0, y1, lu, lv, nu, nv, g) {
  const R = crect(0, 0, 2 * hu, 2 * hv), Lb = crect(0, 0, 2 * lu, 2 * lv);
  T.wall(lobby, Lb, g - 2, y0); T.soffit(R, y0, { c: 0xe8e2d2 });
  for (let i = 0; i <= nu; i++) for (const s of [-1, 1]) T.box(BLK, -hu + .1 + (2 * hu - 1.1) * i / nu, s * hv - (s > 0 ? 1 : 0), -hu + 1.1 + (2 * hu - 1.1) * i / nu, s * hv + (s > 0 ? 0 : 1), g - 2, y0, 'metal_panel');
  for (let i = 1; i < nv; i++) for (const s of [-1, 1]) T.box(BLK, s * hu - (s > 0 ? 1 : 0), -hv + (2 * hv - 1) * i / nv, s * hu + (s > 0 ? 0 : 1), -hv + 1 + (2 * hv - 1) * i / nv, g - 2, y0, 'metal_panel');
  T.wall(S.plain(BLK, 'metal_panel'), R, y0, y0 + 1.4); T.wall(steel, R, y0 + 1.4, y1 - 11); T.wall(vent, R, y1 - 11, y1 - 1.2); T.wall(S.plain(BLK, 'metal_panel'), R, y1 - 1.2, y1); T.cap(R, y1 - .8, { c: 0x55534f });
  T.fins(0x242322, R, y0, y1, 1.524, .2, .1); const p = crect(0, 0, hu * 1.1, hv * .9); T.wall(vent, p, y1 - .8, y1 + 3.2); T.cap(p, y1 + 3.2, { c: 0x4c4b48 }); beacons(T, R, y1);
}
const info = (built, height, text) => ({ built, architect: 'Ludwig Mies van der Rohe; John B. Parkin; Bregman + Hamann', height, text });
const B = (hu, hv) => crect(0, 0, 2 * hu, 2 * hv);
const tw = (id, name, x, z, hu, hv, y0, y1, lu, lv, nu, nv, g, inf) => fin({ id, name, x, z, foot: B(hu, hv), solid: [[B(lu, lv), y1], [B(hu, hv), y1, y0]], info: inf, seed: 7 + hu, lights: [[lu + 3, 0, y0 - 1.5, 45, 18], [-lu - 3, 0, y0 - 1.5, 45, 18], [0, lv + 2.5, y0 - 1.5, 55, 22], [0, -lv - 2.5, y0 - 1.5, 55, 22], [lu * .6, lv + 2.5, y0 - 1.5, 45, 18], [-lu * .6, lv + 2.5, y0 - 1.5, 45, 18]],
  make(T) { slab(T, hu, hv, y0, y1, lu, lv, nu, nv, g); if (!T.far) for (const s of ['S', 'N']) doors(T, 0, s === 'S' ? lv : -lv, s, g + .1, 4, 0x1a1a1a); } });
const PAV = rect(24.1, -80, 70.5, -37.7);
const plazaL = fin({
  id: 'td-centre-plaza', name: 'TD Centre plaza and banking pavilion', x: CX, z: CZ, near: 480, foot: [PAV], solid: [[PAV, 17]],
  hide: { ground: [], tree: [], furniture: [] }, info: info('1967', 8, 'The single-room banking pavilion on King Street, and the lawn where Joe Fafard’s seven bronze cows, "The Pasture" (1985), lie in the grass.'),
  signs: [{ t: 'TD', u: 47, v: -80.35, y: 15.6, h: 1, face: 'N', color: 0x54c25a }], lights: [[47, -84, 14, 55, 20], [20, -60, 14, 45, 18], [47, -34, 14, 45, 18], [-80, 30, 12, 20, 14], [-60, 20, 12, 20, 14], [-20, 34, 13, 40, 18], [20, 34, 13, 40, 18], [0, -34, 13, 40, 18]],
  make(T) {
    // pavilion: 15 x 15 m clear-span grid, deep black fascia, full-height glass
    T.wall(S.lobby({ fh: 6, bay: 3.05, win: [0, 0, 1, 1], gl: 'clear', fr: 'BLACK', rgb: BLK }), PAV, G - 1, 15); const o = outset(PAV, .35); T.wall(S.plain(BLK, 'metal_panel'), o, 14.8, 16.9); T.cap(o, 16.8, { c: 0x605e59 }); T.soffit(o, 14.8);
    if (T.far) return; T.fins(BLK, PAV, G, 14.8, 3.05, .35, .16); doors(T, 47, -37.7, 'S', G + .1, 3, 0x1a1a1a); doors(T, 47, -80, 'N', G + .1, 3, 0x1a1a1a);
    // Saint-Jean granite plaza in the 1.5 m Mies grid; the lawn drops in flush
    // the plaza ends at the north sidewalk of Wellington Street (v = 43)
    const lawn = rect(-101, 14, -52, 39), Y = G + .12; plaza(T, rect(-116, -41, 53, 42.5), Y, 0x8f8f8d, 'granite_dark', [lawn.slice().reverse()]);
    T.G.mat(K.GREEN, 19, 3, 0, [96, 128, 62]).win(0, 0, 1, 1).csize(1, 1); T.cap(lawn, Y + .04, { kind: K.GREEN, layer: 'grass', c: 0x6f8f47 }); const cb = 0x7b7a77; T.box(cb, -101.3, 13.7, -51.7, 14, Y, Y + .42, 'granite_dark'); T.box(cb, -101.3, 39, -51.7, 39.3, Y, Y + .42, 'granite_dark'); T.box(cb, -101.3, 14, -101, 39, Y, Y + .42, 'granite_dark'); T.box(cb, -52, 14, -51.7, 39, Y, Y + .42, 'granite_dark');
    for (const v of [-34, -24]) for (const u of [-28, -4]) { planter(T, u, v, u + 9, v + 2.4, Y, .5, 0x5f5e5b); bench(T, u + 4.5, v + 3.6, Y, 4); } for (let i = 0; i < 6; i++) bench(T, -98 + i * 8.6, 11.8, Y, 3.4);
  },
  extra(lib, ctx, g, far) { if (!far) g.add(cows(lib)); },
});
/** seven resting cows, bronze */
function cows({ THREE, MeshBuilder, mat }) {
  const b = new MeshBuilder(), M = (x, y, z, sx, sy, sz, rx = 0, ry = 0, rz = 0) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz)), sp = new THREE.SphereGeometry(1, 14, 10), sm = new THREE.SphereGeometry(1, 8, 6), cn = new THREE.ConeGeometry(1, 1, 6);
  const L = [[-92, 19, .4], [-84, 25, 2.1], [-90, 34, 3.6], [-74, 20, 1.2], [-71, 31, 5.2], [-60, 23, 2.8], [-62, 35, .1]];
  L.forEach(([u, v, a], i) => b.at(u, G + .16, v, a, 1, () => {
    const t = (i % 3 - 1) * .5; b.add('br', sp, M(0, .5, 0, 1.12, .56, .5)).add('br', sp, M(.55, .62, 0, .5, .52, .42)).add('br', sp, M(-.65, .55, .05, .55, .52, .5)).add('br', sp, M(1.05, .92, t * .2, .5, .23, .2, 0, -t, .75)).add('br', sp, M(1.5, 1.16, t * .5, .34, .17, .16, 0, -t, -.35)).add('br', sm, M(1.78, 1.05, t * .72, .13, .11, .13, 0, -t, 0));
    for (const s of [-1, 1]) { b.add('br', sm, M(1.3, 1.28, t * .4 + s * .22, .07, .05, .15, s * .4, 0, 0)).add('br', cn, M(1.36, 1.4, t * .4 + s * .12, .03, .16, .03, s * .5, 0, 0)).add('br', sm, M(.85, .16, s * .42, .48, .11, .1, 0, s * .2, 0)).add('br', sm, M(.5, .14, s * .5, .3, .1, .09, 0, s * 2.7, 0)).add('br', sm, M(-.5, .2, s * .5, .52, .17, .14, 0, s * .12, 0)); }
    b.add('br', sm, M(-1.18, .4, .1, .05, .36, .05, 0, 0, -.25));
  }));
  return b.build({ br: mat({ color: 0x5b3f28, metalness: .85, roughness: .42 }) });
}
// 222 Bay (1991, black glass and steel) over the 1937 Stock Exchange
const BA = rect(-17.4, -29.4, 17.2, 28), TSE = rect(-17.8, -29.6, 17.8, 45), LS = 0xc9bfa9;
const bay222 = fin({
  id: 'design-exchange', name: 'Design Exchange and 222 Bay', x: 538.3, z: -588.9, seed: 23, foot: [BA, TSE], solid: [[TSE, 22], [BA, 142]],
  info: { built: '1937 / 1991', architect: 'George & Moorhouse with S. H. Maw; Bregman + Hamann / Scott Tan de Bibiana', height: 133, text: 'The Moderne former Toronto Stock Exchange, with Charles Comfort’s 23 m stone frieze of workers, now carries a TD Centre tower on its back.' },
  signs: [{ t: 'DESIGN EXCHANGE', u: 18.9, v: 8, y: 14.2, h: .7, face: 'E', color: 0xe9dcc0, glow: .5, font: 'Georgia, serif', ls: 6 }], lights: [[22, 8, 15, 55, 20], [22, -6, 15, 45, 18], [22, 22, 15, 45, 18]],
  make(T) {
    T.wall(steel, BA, 35.5, 131); T.wall(vent, BA, 131, 140.8); T.wall(S.plain(BLK), BA, 140.8, 142); T.cap(BA, 141.4, { c: 0x55534f }); T.fins(0x242322, BA, 35.5, 142, 1.524, .2, .1); beacons(T, BA, 142);
    T.wall(steel, BA, 20, 35.5); const an = rect(-17.8, 30.2, 17.8, 45); T.wall(S.lobby({ bay: 3.05, gl: 'bronze', fr: 'BLACK', rgb: BLK }), TSE, 5, 20.4, { cap: true }); T.wall(steel, an, 20.4, 73.5, { cap: { c: 0x55534f } });
    // the Exchange facade on Bay Street: rose granite base, limestone block, five tall windows, frieze over the doors
    const f = rect(17, -13.5, 18.6, 30), e = T.edge([18.6, 30], [18.6, -13.5]); T.wall(S.plain(0x8d7668, 'granite_dark'), f, 5, 11); T.wall(S.plain(LS, 'limestone'), f, 11, 35.3); T.cap(f, 35.3, { c: LS, layer: 'limestone', kind: K.PAVER });
    const win = S.punched({ fh: 15, bay: 3.2, win: [.06, .02, .94, .98], rgb: 0x9b8a62, layer: 'metal_brushed', gl: 'dark', fr: 'BRONZE', flags: 0 }); for (let i = 0; i < 5; i++) { const s = 6.2 + i * 6.55; T.panel(win, e, s, s + 3.4, 17.5, 32.5, .03, { nx: 2, ny: 4 }); }
    T.panel(S.shop({ fh: 3.4, bay: 3, rgb: 0x5d5140, fr: 'BRONZE' }), e, 15, 28.5, 9.6, 13, .03);
    if (!T.far) { const Q = T.solid(0xddd4c0, 'limestone'); for (let i = 0; i < 6; i++) { const s = 4.55 + i * 6.55; Q.ebox(e, s - .5, s + .5, 16.6, 33.6, 0, .35, 0, 'kb'); }
      Q.ebox(e, 10, 33.5, 14.9, 16.6, 0, .12, 0, 'k'); const Z = T.solid(0xb9ad95, 'limestone'); for (let i = 0; i < 26; i++) { const s = 10.6 + i * .88, h = 1.15 + .25 * ((i * 7) % 3) / 2; Z.ebox(e, s, s + .34, 15, 15 + h * .78, .1, .26, 0, 'kb'); Z.ebox(e, s + .08, s + .26, 15 + h * .8, 15 + h, .1, .27, 0, 'kb'); if (i % 3 === 0) Z.ebox(e, s + .3, s + .75, 15.5, 15.75, .1, .24, 0, 'kb'); } T.bands(0xddd4c0, f, [34.6], .7, .25, 'limestone'); }
  },
});
export default [
  tw('td-bank-tower', 'Toronto-Dominion Bank Tower', CX, CZ, 37.35, 19.15, 17.4, 230.8, 27.5, 15.25, 8, 4, G, info('1967', 223, '56 storeys of black-painted steel and bronze glass; Canada’s tallest building when it opened, and the start of the modern skyline.')),
  tw('td-north-tower', 'TD North Tower', 397.4, -599.3, 32.45, 19.15, 17.4, 191.4, 22.9, 15.25, 7, 4, G, info('1969', 183, 'Second of the original pair of Mies towers.')),
  tw('td-west-tower', 'TD West Tower', 343.3, -513.1, 18.95, 23.65, 17.4, 137.6, 15.25, 13.7, 4, 5, 9.0, info('1974', 128, 'Third tower of the Toronto-Dominion Centre.')),
  tw('td-south-tower', 'TD South Tower', 460.5, -459.4, 27.45, 19.2, 20.6, 161.4, 17.4, 15.5, 6, 4, 7.2, info('1985', 154, 'Built across Wellington Street from the original group.')),
  plazaL, bay222,
];
