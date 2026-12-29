// Massey Tower (Hariri Pontarini, 207 m) behind the 1905 Canadian Bank of Commerce front on Yonge Street. Plan from the City of Toronto 3D massing.
import { tower, S, K, rect, inset, outset, divide } from './_tower_kit.js';
const P = [[-23, -10], [-22.4, 6.5], [-19.1, 10.6], [15.2, 10.6], [19.6, 7.3], [19.8, -15.8], [11.3, -14.8], [-5.8, -15.6]], CORE = [[-21, -9.4], [-20.4, 8.8], [17.8, 8.6], [17.8, -14], [-5.8, -14]], POD = rect(-26, -14.5, 25, 13), BANK = rect(-31, -9.5, -17, 8.5);
export default tower({
  id: 'massey-tower', name: 'Massey Tower', x: 614, z: -1215, g: 13.6, foot: [POD, BANK], solid: [[POD, 26], [BANK, 17], [P, 205]],
  info: { built: '1905 / 2019', architect: 'Darling & Pearson (bank), Hariri Pontarini (tower)', height: 207, text: 'Sixty storeys of softly curling balconies rise behind the granite temple front of a former Canadian Bank of Commerce branch.' },
  make(T) {
    T.wall(S.curtain({ fh: 5, gl: 'grey', fr: 'GREY' }), POD, 0, 26, { skirt: true, cap: {} }); const base = divide(CORE, T.far ? 8 : 4), out = outset(base, 1), N = base.length, fh = 2.98, n = 57;
    if (!T.far) T.wall(S.condo({ fh, gl: 'grey', fr: 'GREY', rgb: 0x7f8283 }), CORE, 26, 26 + n * fh);
    T.balconies((i) => base.map((p, k) => { const s = k / N * Math.PI * 2, d = 1.5 + 0.85 * Math.sin(s * 4 + Math.sin(i * 0.22) * 2.2); return [p[0] + (out[k][0] - p[0]) * d, p[1] + (out[k][1] - p[1]) * d]; }), base, { y0: 29, fh, n: n - 1, slab: 0xf0f0ec, far: 7, farN: 16, glass: [222, 232, 230] });
    T.wall(S.curtain({ fh: 3, gl: 'silver' }), inset(CORE, 0.5), 26 + n * fh, 203, { cap: {} }).wall(S.louvre(), inset(CORE, 5), 203, 207, { cap: {} }).bands(0xf0f0ec, CORE, [26 + n * fh, 202.4], 0.6, 0.5).lamp(0, 0, 207);
    // bank front: granite temple with four Corinthian-scale columns facing Yonge (west)
    const st = 0xcabfa9; T.wall(S.plain(st, 'limestone'), BANK, -2, 15.5, { cap: {} }); const W = -31; T.box(st, W - 2.3, -9.5, W, 8.5, -1, 1.4, 'limestone').box(st, W - 2.5, -9.8, W + 0.3, 8.8, 12.2, 14.4, 'limestone', '').box(0xb8ad98, W - 2.9, -10.2, W + 0.6, 9.2, 14.4, 15, 'limestone', '').box(st, W - 1.8, -9.5, W + 1, 8.5, 15, 16.8, 'limestone');
    for (const v of [-7.6, -2.9, 1.9, 6.6]) { T.column(st, W - 1.3, v, 1.4, 11.6, 0.72, 'limestone', 14, 0.62); T.box(st, W - 2.2, v - 0.9, W - 0.4, v + 0.9, 11.5, 12.2, 'limestone', ''); T.box(st, W - 2.2, v - 0.9, W - 0.4, v + 0.9, 1.4, 1.8, 'limestone', 'b'); }
    if (!T.far) { const e = T.edge([W, -9.5], [W, 8.5]), f = e.dz > 0 ? T.edge([W, 8.5], [W, -9.5]) : e, g = -f.dz < 0 ? f : e; T.panel(S.lobby({ fh: 9, bay: 1.6, fr: 'BRONZE', rgb: 0x6b5a45 }), g, 2.2, 15.8, 1.6, 10.6, 0.05); }
  },
});
