// Ice Condominiums at York Centre (architectsAlliance, 196 m and 228 m): rounded plans and the perforated roof discs from the City of Toronto 3D massing.
import { tower, S, K, inset, outset, ellipse, divide, simp } from './_tower_kit.js';
import { inside } from '../modules/buildings/poly.js';
const A = [[-38.9, 6.5], [-40.7, 14.5], [-41.1, 22.7], [-40.8, 26.8], [-38.9, 34.7], [-31.5, 34.9], [-26.7, 33.9], [-20, 30.9], [-16, 28], [-14.7, 21.2], [-14, 12.4], [-14.3, 1.8], [-19.4, 1], [-27.1, 1.5], [-34.5, 3.8]];
const B = [[5, -28.5], [4.4, -18.3], [4.7, -13.2], [6.6, -3.2], [8.2, 1.7], [11.8, 3.4], [17.7, 4.8], [21.7, 4.8], [27.6, 3.6], [30.3, -4], [31.6, -12.1], [31.7, -16.1], [30.8, -24.2], [24.8, -26.9], [18.3, -28.6], [11.7, -29.1]];
const POD = [[-42.3, 3], [-42.5, 21.2], [-40.3, 39.8], [-22.2, 36.3], [-4.4, 30.9], [8.8, 25.2], [19.4, 18.4], [28.6, 8.3], [34.2, -18.5], [33.5, -36], [1.6, -37.3], [0.3, -10.1], [-5.3, -3.2], [-31.5, 0.3]];
export default tower({
  id: 'ice', name: 'Ice Condominiums', x: 428, z: 71, g: 2, near: 500, foot: [POD], solid: [[POD, 9], [A, 198], [B, 230]],
  info: { built: '2014', architect: 'architectsAlliance', height: 234, text: 'Twin rounded towers beside the Gardiner Expressway, topped by thin white roof discs punched with circular holes.' },
  make(T) {
    const gl = S.condo({ fh: 2.95, bay: 1.4, gl: 'bluegreen', fr: 'LGREY', rgb: 0xe2e4e2, win: [0, 0.08, 1, 0.95] });
    T.wall(S.lobby({ fh: 9, bay: 3, win: [0, 0.01, 1, 0.9], fr: 'LGREY' }), POD, 0, 9, { skirt: true, cap: { kind: K.PAVER, layer: 'concrete', c: 0xaaa9a4 } }).bands(0xeceeec, POD, [8.5], 0.9, 1.1);
    for (const [P, n, h] of [[A, 62, 197], [B, 73, 229]]) {
      const y0 = 9, fh = 2.95, core = inset(P, 1.5), m = Math.floor((h - 8 - y0) / fh); if (!T.far) T.wall(gl, core, y0, y0 + m * fh);
      // balcony rings are open for stretches that migrate round the tower, leaving glass bays between
      T.balconies(P, core, { y0: y0 + fh, fh, n: m - 1, slab: 0xf1f1ee, t: 0.25, glass: [214, 232, 230], wall: [214, 222, 221], gl: 'bluegreen', farN: 16, guardEdge: (k, i) => ((k + (i >> 2)) % 8) > 0 });
      const y = y0 + m * fh; T.wall(S.louvre({ rgb: 0xc2c6c7 }), inset(P, 4.5), y, h - 0.2); if (!T.far) for (const p of simp(inset(P, 1.2), 9)) T.column(0xeeeeea, p[0], p[1], y, h, 0.28, 'metal_panel', 8);
      T.cap(P, y, { kind: K.MEMB, layer: 'concrete', c: 0xd5d5d1 });
      const D = outset(P, 0.9), H = []; let cu = 0, cv = 0; for (const p of P) { cu += p[0] / P.length; cv += p[1] / P.length; } const I = inset(P, 1.9), step = T.far ? 7 : 4.1, r = T.far ? 2.1 : 1.35; for (let i = -4; i <= 4; i++) for (let j = -5; j <= 5; j++) { const u = cu + (i + (j & 1) / 2) * step, v = cv + j * step * 0.87; if (inside(u, v, I)) H.push(ellipse(u, v, r, r, T.far ? 5 : 12).reverse()); }
      T.cap(D, h + 0.5, { kind: K.MEMB, layer: 'concrete', c: 0xf0f0ec, holes: H }).soffit(D, h, { c: 0xeeeeea, holes: H }).wall(S.plain(0xf3f3f0, 'metal_panel'), D, h, h + 0.5); if (!T.far) for (const q of H) for (let k = 0; k < q.length; k++) { const a = q[k], b = q[(k + 1) % q.length]; T.quad(S.plain(0xe8e8e4, 'metal_panel'), [a[0], h, a[1]], [b[0], h, b[1]], [b[0], h + 0.5, b[1]], [a[0], h + 0.5, a[1]]); }
      T.wall(S.louvre({ rgb: 0xaeb3b5 }), inset(P, 9), h + 0.5, h + 4.5, { cap: {} }); T.lamp(cu, cv, h + 4.5);
    }
  },
});
