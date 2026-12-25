// Scotia Plaza (1988, 275 m, red Napoleon granite, stepped parallelogram with its V-notch) and the 1951 Bank of Nova Scotia building at 44 King West.
// Plans and heights: City 3D Massing 2026.
import { fin, S, K, F, rect, inset, outset, fix, plaza, doors, planter, beacons, mast } from './_fin_kit.js';
const P = [[-19.35, -14.8], [-15.3, -14.8], [-15.3, -18.8], [-11.3, -18.8], [-11.3, -22.8], [-7.3, -22.8], [-7.3, -26.8], [-3.3, -26.8], [-3.3, -30.8], [.7, -30.8], [.7, -34.7], [4.7, -34.7], [4.7, -38.8], [15.3, -38.8], [15.3, -34.7], [19.35, -34.7],
  [19.35, 14.8], [15.2, 14.8], [15.2, 18.8], [11.2, 18.8], [11.2, 22.8], [7.2, 22.8], [7.2, 26.8], [3.2, 26.8], [3.2, 30.8], [-.8, 30.8], [-.8, 34.8], [-4.8, 34.8], [-4.8, 38.8], [-15.4, 38.8], [-15.4, 34.8], [-19.35, 34.8]];
const NY = [233.6, 241.4, 249.2, 257, 264.8, 273], TOP = 284, G = 9.6, RED = 0x9c5444;
// plan with the notch cut 4 m deep and widening by 6.2 m per step: east face centred on v = -9.9, west face on v = 10
const cut = (h) => { const o = []; P.forEach((p, i) => { o.push(p); if (i === 15) o.push([19.35, -9.9 - h], [15.3, -9.9 - h], [15.3, -9.9 + h], [19.35, -9.9 + h]); if (i === 31) o.push([-19.35, 10 + h], [-15.35, 10 + h], [-15.35, 10 - h], [-19.35, 10 - h]); }); return o; };
const gran = S.curtain({ fh: 3.92, bay: 1.62, win: [.13, .34, .87, .98], rgb: RED, layer: 'granite_dark', solid: true, gl: 'bronze', fr: 'BRONZE', seed: 17 });
const pier = S.plain(RED, 'granite_dark'), glassy = S.curtain({ fh: 3.92, bay: 1.35, win: [0, .16, 1, 1], gl: 'bronze', fr: 'BRONZE', rgb: 0x5b352c, seed: 19 });
// 44 King West: stepped limestone slab, King Street front at v = 61.7
const K0 = [[-71.3, -8.8], [-26, -8.8], [-26, 61.7], [-71.3, 61.7]], K1 = [[-67.5, -5], [-39.7, -5], [-39.7, 12.3], [-26.3, 12.3], [-26.3, 61.7], [-67.5, 61.7]], K2 = [[-67.4, -5], [-39.7, -5], [-39.7, 12.3], [-43.5, 12.3], [-43.5, 44.3], [-26.3, 44.3], [-26.3, 61.7], [-67.5, 61.7]],
  K3 = [[-63.5, -5], [-43.4, -5], [-43.4, 44.3], [-30.5, 44.3], [-30.5, 61.7], [-63.5, 61.7]], K4 = [[-60.9, -2.8], [-46.2, -2.8], [-46.2, 44.3], [-33.1, 44.3], [-33.1, 59.4], [-60.9, 59.4]];
const STONE = 0xcfc6b2, ks = (o) => S.punched({ fh: 3.55, bay: 2.06, win: [.2, .2, .8, .88], rgb: STONE, layer: 'limestone', flags: 0, gl: 'grey', fr: 'BRONZE', seed: 51, ...o });
const AN = [[-19.3, -58.8], [19.3, -58.8], [19.3, -34.7], [-3, -26], [-19.3, -12]], AS = [[-19.4, 34], [3, 27], [19.3, 13], [19.3, 58.8], [-19.4, 58.8]];
export default fin({
  id: 'scotia-plaza', name: 'Scotia Plaza', x: 590.9, z: -780.5, seed: 5,
  foot: [P, rect(-19.4, -58.8, 19.3, 58.8), K0], solid: [[P, 284], [AN, 29], [AS, 29], [K0, 30], [K3, 100]],
  info: { built: '1988', architect: 'WZMH Architects', height: 275, text: '68 storeys of red Napoleon granite from Sweden, stepped back in plan and split by a V-shaped notch at the top. The 1951 Bank of Nova Scotia building stands in front.' },
  signs: [{ t: 'Scotiabank', u: -10, v: 39.2, y: 278.6, h: 2, w: 10, face: 'S', color: 0xff3527 }, { t: 'Scotiabank', u: 10, v: -39.2, y: 278.6, h: 2, face: 'N', color: 0xff3527 },
    { t: 'THE BANK OF NOVA SCOTIA', u: -46.7, v: 62.1, y: 23.4, h: 1.15, face: 'S', color: 0xd9c79a, glow: .35, font: 'Georgia, serif', ls: 4 }, { t: 'SCOTIA PLAZA', u: 0, v: 59.3, y: 16.2, h: .9, face: 'S', color: 0xffe9c8 }],
  lights: [[-58, 66, 15, 70, 24], [-46, 66, 15, 70, 24], [-34, 66, 15, 70, 24], [-10, 63, 14, 60, 22], [8, 63, 14, 60, 22], [0, -62, 14, 60, 22]],
  make(T) {
    // granite shaft; the short returns of each step stay solid stone like the real corner piers
    const st = (i, e) => e.L < 4.6 ? S.curtain({ fh: 3.92, bay: 4.1, win: [.24, .34, .76, .98], rgb: RED, layer: 'granite_dark', solid: true, gl: 'bronze', fr: 'BRONZE', seed: 17 }) : gran;
    T.wall(S.lobby({ fh: 10, bay: 2.7, win: [.12, .02, .88, .86], rgb: RED, layer: 'granite_dark', gl: 'bronze', fr: 'BRONZE' }), P, 4, 29.3); T.wall(st, P, 29.3, NY[0]);
    for (let k = 0; k < 6; k++) { const h = 3.1 + 3.1 * k, R = cut(h), y1 = NY[k + 1] ?? TOP - 1.4; T.wall((i, e) => { const m = [e.ax + e.dx * e.L / 2, e.az + e.dz * e.L / 2]; return Math.abs(Math.abs(m[0]) - 15.33) < .1 && e.L > 5 && Math.abs(Math.abs(m[1]) - 10) < .3 ? glassy : e.L < 4.6 && Math.abs(Math.abs(m[0]) - 17.3) < .2 && Math.abs(m[1]) < 30 ? pier : st(i, e); }, R, NY[k], y1);
      // ledge at the foot of each step
      for (const [u0, u1, c] of [[15.3, 19.35, -9.9], [-19.35, -15.35, 10]]) { const p = k ? 3.1 * k : 0; if (!k) T.cap(rect(u0, c - h, u1, c + h), NY[k], { c: RED, layer: 'granite_dark', kind: K.PAVER }); else { T.cap(rect(u0, c - h, u1, c - p), NY[k], { c: RED, layer: 'granite_dark', kind: K.PAVER }); T.cap(rect(u0, c + p, u1, c + h), NY[k], { c: RED, layer: 'granite_dark', kind: K.PAVER }); } } }
    const top = cut(18.6); T.wall(pier, top, TOP - 1.4, TOP); T.cap(top, TOP - 1, { c: 0x6f6a66 }); const mp = rect(-10, -16, 10, 16); T.wall(S.louvre({ rgb: 0x7c4a40 }), mp, TOP - 1, TOP + 2.2); T.cap(mp, TOP + 2.2);
    beacons(T, [[-15, 38], [15, -38], [19, 14], [-19, -14], [19, -34], [-19, 34]], TOP); mast(T, 4, -4, TOP + 2.2, TOP + 12, .2);
    // glazed atrium halls at King and at Adelaide
    for (const r of [AN, AS]) { T.wall(S.lobby({ fh: 9.5, bay: 3.1, gl: 'clear', fr: 'BRONZE', rgb: RED, layer: 'granite_dark', win: [.03, .02, .97, .97] }), r, 4, 28.4); T.wall(S.plain(RED, 'granite_dark'), r, 28.4, 29.6); T.cap(r, 29.5, { kind: K.SKYLIGHT, c: 0x8d7a6d }); }
    // 44 King West
    const base = (i) => i === 2 ? S.shop({ fh: 9, bay: 6.4, win: [.16, .04, .84, .9], rgb: STONE, layer: 'limestone', fr: 'BRONZE' }) : ks({ fh: 4.4 });
    const front = (o) => (i, e) => Math.abs(e.dz) < .1 && e.az > 50 ? ks({ win: [.24, .12, .76, .94], flags: F.SPARSE * 0, ...o }) : ks(o);
    T.wall(S.plain(STONE, 'limestone'), K0, 4, G + .3); T.wall(base, K0, G + .3, 21.5); T.wall(S.plain(STONE, 'limestone'), K0, 21.5, 25.5); T.wall(front(), K0, 25.5, 30.5, { cap: true });
    T.wall(front(), K1, 30.5, 52.6, { cap: true }); T.wall(front(), K2, 52.6, 77.4, { cap: true }); T.wall(front(), K3, 77.4, 99.6, { cap: true }); T.wall(S.punched({ fh: 7.7, bay: 2.6, win: [.25, .1, .75, .8], rgb: STONE, layer: 'limestone', flags: 0, gl: 'dark', seed: 53 }), K4, 99.6, 107.3); T.cap(K4, 107.2);
    for (const [r, y] of [[K0, 30.3], [K1, 52.4], [K2, 77.2], [K3, 99.4], [K4, 107.1]]) T.bands(0xd9d1be, r, [y], .7, .35, 'limestone'); beacons(T, [K4[0], K4[4]], 107.8);
    if (!T.far) {
      // fluted piers on the King Street front, carved entrance surround, sculpted panel band
      const e = T.edge([-26, 61.7], [-71.3, 61.7]), Q = T.solid(0xd6cdb9, 'limestone'); for (let s = 3.2; s < 45; s += 6.47) Q.ebox(e, s - .55, s + .55, G, 21.5, 0, .55, 0, 'kb'); for (let s = 2; s < 44; s += 4.12) Q.ebox(e, s - .3, s + .3, 25.5, 99, 0, .28, 0, 'kb');
      for (let s = 4; s < 43; s += 2.6) Q.ebox(e, s - .9, s + .9, 22.1, 22.35, 0, .3, 0, 'kb'); doors(T, -46.7, 61.7, 'S', G, 3, 0x6d5530); T.canopy(T.edge([-4, 58.8], [6, 58.8]).L ? T.edge([6, 58.8], [-6, 58.8]) : 0, 0, 12, 15, 3.4, 0x5b2f27); doors(T, 0, 58.8, 'S', G, 4, 0x4a3026); doors(T, 0, -58.8, 'N', G, 3, 0x4a3026);
      plaza(T, rect(-22, 58.8, 19, 63), G + .1, 0x9b6a5e); planter(T, 9, 60.5, 15, 62.6, G + .1, .7, RED); planter(T, -18, 60.5, -11, 62.6, G + .1, .7, RED);
    }
  },
});
