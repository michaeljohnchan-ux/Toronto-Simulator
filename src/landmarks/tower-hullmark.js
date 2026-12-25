// North York Centre: Hullmark Centre (Kirkor) at Yonge and Sheppard with its curved neighbour, and Emerald Park (Rosario Varacalli). From the City of Toronto 3D massing.
import { tower, S, rect, inset, round } from './_tower_kit.js';
const HP = [[-47.6, 20.8], [-51, 55.7], [-17, 62], [19.9, 60.5], [36.2, 41.1], [31.1, -19.5], [34.8, -19.6], [35.2, -61.1], [-15, -63.2], [-22.5, -33.4], [-40.2, -18.4]], H1 = [[0.1, -60.5], [0.7, -30.8], [35.7, -31.5], [35.2, -61.1]], H2 = [[-47.6, 20.8], [-51, 55.7], [-21.5, 58.6], [-18, 23.7]];
const NP = [[-26.5, -29.6], [-31.7, 26.5], [26.5, 25.2], [31.5, -26.9]], N = [[-15, -15.6], [-13.6, -6.4], [-9.5, 2.8], [-4, 10.5], [1.5, 16], [8, 20], [18.3, 13], [16.8, 4.1], [13.5, -3.5], [8.1, -11.6], [1.7, -18], [-5, -22]];
const EP = [[-47.8, -26], [-46.7, 27.5], [-34.6, 33.3], [26.7, 26.5], [49.7, 21.7], [54.5, -27]], E1 = [[-32.9, -22.2], [-32, 25.2], [-19.8, 24.3], [-12.7, 20.8], [-13.5, -21.1], [-24.1, -23.8]], E2 = [[17.9, -23.3], [18.8, 24.2], [30.4, 23.3], [37.5, 19.8], [36.7, -22.1], [29.4, -24.8]];
export default [tower({
  id: 'hullmark', name: 'Hullmark Centre', x: -2097, z: -13110, g: 99.8, foot: [HP], solid: [[HP, 26], [H1, 168], [H2, 122]],
  info: { built: '2014', architect: 'Kirkor Architects', height: 168, text: 'The gateway to North York Centre, built directly over Sheppard-Yonge station.' },
  make(T) { T.podium(HP, 26, { gf: 6, c: 0xc9cdce }); for (const [P, h] of [[H1, 168], [H2, 122]]) { T.shaft(P, { y0: 26, h, top: 6, d: 1.6, slab: 0xeeefec, wall: S.condo({ gl: 'bluegreen', fr: 'LGREY' }), skip: (k, i) => k % 2 === 0 && i % 10 === 9 }); const e = T.edges(P)[1]; T.wall(S.curtain({ fh: 3, gl: 'blue', fr: 'LGREY' }), inset(P, 7), h - 8, h + 1, { cap: {} }); } },
}), tower({
  id: 'hullmark-west', name: 'Tridel Gibson Square corner tower', x: -2218, z: -13110, g: 96.5, foot: [NP], solid: [[NP, 41], [N, 175]], info: { height: 175, text: 'A lens-shaped tower facing Hullmark Centre across Yonge Street.' },
  make(T) { const P = T.far ? N : round(N, 3, 2); T.podium(NP, 40, { up: S.curtain({ fh: 4, gl: 'blue', fr: 'LGREY' }), gf: 6, c: 0xb9c0c3 }); T.wall(S.skin({ fh: 3, bay: 1.5, gl: 'blue', fr: 'LGREY', rgb: 0xaebbc1, win: [0, 0.14, 1, 1] }), P, 40, 165, { cap: {} }).wall(S.louvre(), inset(N, 3), 165, 175, { cap: {} }).bands(0xe2e7e8, P, [40, 102, 164.6], 0.9, 0.4).lamp(2, 0, 175); },
}), tower({
  id: 'emerald-park', name: 'Emerald Park', x: -2225, z: -13026, g: 103.1, foot: [EP], solid: [[EP, 14], [E1, 128], [E2, 144]], info: { built: '2015', architect: 'Rosario Varacalli', height: 144, text: 'Two green-glass towers with bulging, faceted sides, which give the pair its gem-like name.' },
  make(T) {
    T.podium(EP, 14, { gf: 6, up: S.curtain({ gl: 'green', fr: 'LGREY' }) }); const g = S.skin({ fh: 3, bay: 1.5, gl: 'green', fr: 'GREEN', rgb: 0x9fb8a6, win: [0, 0.14, 1, 1] }), w = S.condo({ fh: 3, gl: 'green', fr: 'LGREY', rgb: 0xe1e4de });
    for (const [P, h, dir] of [[E1, 120, -1], [E2, 134, 1]]) { const B = (d) => P.map((p) => { const out = dir < 0 ? p[0] < -25 : p[0] > 30; return out ? [p[0] + dir * d, p[1]] : p; }), L = [[14, 0], [44, 1], [74, 3.4], [100, 3.6], [h, 0.4]]; for (let i = 0; i + 1 < L.length; i++) T.loft((k) => k % 2 ? w : g, B(L[i][1]), B(L[i + 1][1]), L[i][0], L[i + 1][0]); T.cap(B(0.4), h).wall(S.louvre(), inset(P, 2.5), h, h + 7, { cap: {} }); }
  },
})];
