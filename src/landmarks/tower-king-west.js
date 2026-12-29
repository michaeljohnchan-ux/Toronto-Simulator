// King Street West towers: Theatre Park (architectsAlliance) and Forma east tower (Frank Gehry). Plans and heights from the City of Toronto 3D massing.
import { tower, S, F, rect, inset, divide } from './_tower_kit.js';
const TP = [[-8.9, -17.2], [-8.5, 10.3], [9.4, 10], [9, -17.5]], TB = [[-8.9, -20.2], [-8.5, 17.4], [9.7, 17.2], [9.1, -20.5]];
const FP = [[-16.7, -22.2], [-15.9, 19.5], [12.3, 21.2], [13.4, -22.6]], S1 = [[-6.4, -22.1], [-11.5, -1.1], [-14.7, -1.2], [-15.9, 19.5], [12.3, 21.2], [13.5, 1], [10.2, 0.8], [14.5, -17.1]], S2 = [[-6.4, -22.1], [-12, 1.2], [-15.4, 1.4], [-14.2, 21.7], [14.1, 20], [12.8, -0.3], [10.5, -0.3], [14.5, -17.1]], S3 = [[-11.1, -19.1], [-9.4, 1.1], [-13.6, 1.9], [-9.4, 21.6], [18.2, 15.7], [13.8, -4.7], [10.3, -3.8], [8.8, -20.9]];
export default [tower({
  id: 'theatre-park', name: 'Theatre Park', x: -34, z: -552, g: 10.4, foot: [TB], solid: [[TB, 14], [TP, 157]],
  info: { built: '2014', architect: 'architectsAlliance', height: 157, text: 'A needle-thin 47-storey tower beside the Royal Alexandra Theatre, fronted by a small forecourt on King Street.' },
  make(T) {
    const g = S.skin({ fh: 3.02, bay: 1.45, gl: 'silver', fr: 'LGREY', rgb: 0xbcc6cb, win: [0, 0.14, 1, 1] }); T.podium(TB, 14, { gf: 7, shop: S.lobby({ fh: 7, bay: 3 }), up: S.curtain({ gl: 'silver', fr: 'LGREY' }) }); T.wall(g, TP, 14, 148, { cap: {} }).wall(S.louvre(), inset(TP, 2), 148, 157, { cap: {} }); T.loft(g, TP, TP, 148, 152);
    const ys = []; for (let y = 20; y < 143; y += 3.02) ys.push(y); const E = T.edges(TP); T.stacks(E.map((e, k) => ({ e, s0: 0.3, s1: e.L * 0.42, d: 1.45, skip: (i) => (i >> 2) % 2 === k % 2 })).concat(E.map((e, k) => ({ e, s0: e.L * 0.58, s1: e.L - 0.3, d: 1.45, skip: (i) => (i >> 2) % 2 !== k % 2 }))), ys, { fh: 3.02, slab: 0xe8ebec }); T.bands(0xe8ecee, TP, [14, 74, 147.6], 0.9, 0.4).lamp(0, -3, 157);
  },
}), tower({
  id: 'forma', name: 'Forma', x: -80, z: -522, g: 10.5, foot: [FP], solid: [[FP, 27], [S1, 267]],
  info: { built: 'under construction (2026)', architect: 'Gehry Partners', height: 267, text: 'Frank Gehry was born a few streets from here. Rippling steel and glass boxes are stacked and turned over King Street. Shown complete, as in the City of Toronto planning model.' },
  make(T) {
    T.podium(FP, 26, { up: S.punched({ fh: 5, bay: 3.4, layer: 'metal_panel', rgb: 0xcfd2d1, win: [0.1, 0.1, 0.9, 0.9], flags: 0 }), c: 0xcfd2d1, gf: 6 }); const w = S.skin({ fh: 3.05, bay: 1.5, gl: 'silver', fr: 'LGREY', rgb: 0xc9ced0 }), m = S.punched({ fh: 3.05, bay: 1.6, gl: 'grey', layer: 'metal_brushed', rgb: 0xd3d7d8, win: [0.14, 0.18, 0.86, 0.9], flags: F.HOME });
    for (const [P, a, b, q] of [[S1, 26, 128, 0], [S2, 128, 196, 1], [S3, 196, 258, 2]]) { T.wall((i) => (i + q) % 2 ? m : w, P, a, b, { cap: {}, floor: a > 30 }); if (T.far) continue;
      // crumpled metal sheets hung on alternate faces, each fold line drifting as it climbs
      T.edges(P).forEach((e, k) => { if (e.L < 12 || (k + q) % 2 === 0) return; const n = Math.round(e.L / 3), R = Math.round((b - a) / 6.1); for (let i = 0; i <= n; i++) { const at = (j) => { const s = Math.min(e.L - 0.3, Math.max(0.3, e.L * i / n + Math.sin(j * 0.42 + k * 1.7 + i * 0.35) * 1.1)), d = 0.35 + 0.55 * (0.5 + 0.5 * Math.sin(j * 0.55 + i * 1.3 + k)); return [e.ax != null ? 0 : 0, s, d, a + (b - a) * j / R]; }; const W = (t) => { const [p0, p1] = [P[k], P[(k + 1) % P.length]]; const L = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]), ux = (p1[0] - p0[0]) / L, uz = (p1[1] - p0[1]) / L, cx = P.reduce((q, p) => q + p[0], 0) / P.length, cz = P.reduce((q, p) => q + p[1], 0) / P.length; let nx = uz, nz = -ux; if ((p0[0] - cx) * nx + (p0[1] - cz) * nz < 0) { nx = -nx; nz = -nz; } return [p0[0] + ux * t[1] + nx * t[2], t[3], p0[1] + uz * t[1] + nz * t[2]]; }; for (let j = 0; j < R; j += 2) T.strut(0xe1e4e5, W(at(j)), W(at(j + 2)), 0.34, 'metal_brushed'); } }); }
    T.wall(S.louvre(), inset(S3, 3), 258, 267, { cap: {} }).lamp(1, 0, 267);
  },
})];
