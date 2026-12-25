// The One (1 Bloor West): 85 storeys, 308.6 m. Plan, mega-column positions and mechanical bands from Overture/OSM building parts.
import { tower, S, rect, inset, crect } from './_tower_kit.js';
const COL = [[7.5, 14.6], [15, 6.8], [15, -7.6], [7.5, -15], [-6.8, -15], [-14.4, -7.2], [-14.4, 7], [-6.7, 14.6]];
const PLAN = [[-15.1, -15.7], [15.8, -15.8], [15.9, 15], [-15.1, 15.1]], CH = [[-6.8, -14.4], [7.4, -14.4], [14.3, -7.6], [14.3, 7], [7.4, 13.4], [-6.8, 13.6], [-13.6, 7], [-13.6, -7.2]];
const BR = 0x5a4433, BRL = 0x76593f, M = [[67, 76], [130, 140], [194, 203], [263, 272]];
const POD = [[-14.5, 15.1], [20.5, 15.1], [20.3, 40], [-14.1, 40]], WING = rect(-20.3, -10.2, -15.1, 9.3);
export default tower({
  id: 'the-one', name: 'The One (1 Bloor West)', x: -56, z: -3036, g: 40.4, foot: [PLAN, POD, WING], solid: [[PLAN, 306], [POD, 30], [WING, 35]],
  info: { built: '2017–', architect: 'Foster + Partners / Core Architects', height: 308.6, text: 'An 85-storey tower at Yonge and Bloor whose weight is carried by eight bronze-clad mega columns and diagonal braces outside the glass, leaving column-free shops and homes inside.' },
  make(T) {
    const gl = S.skin({ fh: 3.45, bay: 1.7, gl: 'bronze', fr: 'BRONZE', rgb: BR, win: [0, 0.2, 1, 1] }), lob = S.lobby({ fh: 12, bay: 3.4, win: [0, 0.01, 1, 0.94], fr: 'BRONZE', rgb: BR }), mech = S.louvre({ rgb: 0x3b3029, fh: 4.5, bay: 3.5 });
    T.wall(lob, inset(PLAN, 1.2), 0, 12, { skirt: true }).soffit(PLAN, 12, { c: 0x8a7258 });
    let y = 12; for (const [a, b] of [...M, [296, 296]]) {
      T.wall(gl, PLAN, y, a); if (a < b) { T.wall(mech, CH, a, b); if (!T.far) T.cap(PLAN, a, { c: BR, layer: 'metal_panel' }).soffit(PLAN, b, { c: 0x6b5644 }); }
      // storey-high bronze reveals at each module edge, slim slab lines between
      T.bands(BR, PLAN, [y, a - 0.9], 0.9, 0.35); if (!T.far) { const ys = []; for (let k = y + 3.45 * 2; k < a - 4; k += 6.9) ys.push(k); T.bands(BRL, PLAN, ys, 0.22, 0.22); } y = b;
    }
    T.wall(S.louvre({ rgb: 0x4a3c31 }), inset(PLAN, 4), 296, 305.6, { cap: {} }).cap(PLAN, 296.02);
    // mega columns, ring beam at the crown
    for (const [u, v] of COL) { const l = Math.hypot(u, v), k = 1 + 1.1 / l; T.column(BRL, u * k, v * k, -2, 308.6, 1.25, 'metal_panel', 10); }
    const CR = COL.map(([u, v]) => { const k = 1 + 1 / Math.hypot(u, v); return [u * k, v * k]; });
    for (let i = 0; i < 8; i++) { const a = CR[i], b = CR[(i + 1) % 8]; T.strut(BRL, [a[0], 308, a[1]], [b[0], 308, b[1]], 1); }
    // hybrid exoskeleton: braces fan from the columns to the hung corners and cross between column pairs at every mechanical band
    const face = [[[-6.8, -16.1], [7.5, -16.1], [-15.6, -16.2], [16.3, -16.3]], [[16.2, -7.7], [16.2, 6.8], [16.3, -16.3], [16.4, 15.5]], [[7.5, 15.6], [-6.7, 15.6], [16.4, 15.5], [-15.6, 15.6]], [[-15.6, 7], [-15.6, -7.2], [-15.6, 15.6], [-15.6, -16.2]]];
    for (const [a, b] of [...M, [296, 305]]) for (const [p, q, cp, cq] of face) { const lo = a - 7, hi = b + (a < 290 ? 7 : 0), md = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], B = (s, h1, t, h2, w = 0.95) => T.strut(BRL, [s[0], h1, s[1]], [t[0], h2, t[1]], w);
      B(p, hi, cp, a - 1); B(q, hi, cq, a - 1); if (!T.far) { B(p, lo, cp, a + 1, 0.7); B(q, lo, cq, a + 1, 0.7); } if (T.far) continue; B(p, a, md, b); B(q, a, md, b); B(p, (a + b) / 2 + 4.4, q, (a + b) / 2 + 4.4, 0.8); }
    // Yonge Street podium + west service wing
    T.wall((i, e) => e.L < 1 ? S.plain(BR, 'metal_panel') : S.curtain({ fh: 6, bay: 2.9, gl: 'grey', fr: 'BRONZE', rgb: BR, win: [0, 0.08, 1, 1] }), POD, 6, 30.3).wall(S.shop({ fh: 6, bay: 5.8, rgb: 0x4a3a2e, fr: 'BRONZE' }), POD, 0, 6, { skirt: true }).roof(POD, 30.3, { par: 1.2, style: S.plain(BR, 'metal_panel'), plant: rect(-8, 24, 10, 36), plantH: 4 });
    T.wall(S.plain(0x8d8a84, 'limestone'), WING, -3, 35, { cap: {} }); T.fins(BRL, POD, 6, 31.4, 2.9, 0.35, 0.14);
    if (!T.far) { const E = T.edges(PLAN); T.lamp(16, 0, 308.7); T.lamp(-15, 0, 308.7); for (const e of E) if (e.az < -10 || e.dz > 0.5) T.canopy(e, e.L / 2 - 4, e.L / 2 + 4, 4.6, 2.6, BR); }
  },
});
