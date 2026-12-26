// One Bloor East (Hariri Pontarini, 257 m, 75 storeys): core plan, balcony reach and podium sliced from the City of Toronto 3D massing.
import { tower, S, rect, inset, outset, divide, round, simp } from './_tower_kit.js';
const CORE = [[-15, -16], [14.5, -15.4], [14.2, 18], [-14.6, 17.4]], POD = [[-28.8, -18], [-27.8, 30.6], [-25.7, 36.2], [-26.8, 58], [23.2, 57], [22.8, 36.9], [23.4, 19.5], [33.2, 19.3], [32.6, -15.3], [14.9, -18.8]];
export default tower({
  id: 'one-bloor', name: 'One Bloor East', x: 12, z: -3052, g: 40.5, near: 520, foot: [POD], solid: [[POD, 20], [CORE, 257]],
  info: { built: '2017', architect: 'Hariri Pontarini Architects', height: 257, text: 'Seventy-five storeys at Yonge and Bloor wrapped in white balconies whose edges ripple from floor to floor, so the tower seems to move as you walk round it.' },
  make(T) {
    const fh = 2.95, n = 72, y0 = 34, base = divide(CORE, T.far ? 7 : 4.4), out = outset(base, 1), N = base.length;
    // per-vertex reach: two travelling waves with calm and wild zones, measured range 0 to 3.4 m
    const ringAt = (i) => base.map((p, k) => { const s = k / N * Math.PI * 2, z = 0.5 + 0.5 * Math.sin(i * 0.105 - 0.6), w = 1.75 + z * (1.0 * Math.sin(s * 3 + i * 0.16) + 0.55 * Math.sin(s * 5 - i * 0.23)) + (1 - z) * 0.35 * Math.sin(s * 2 + i * 0.1), d = Math.max(0.25, Math.min(3.3, w)); const l = Math.hypot(out[k][0] - p[0], out[k][1] - p[1]); return [p[0] + (out[k][0] - p[0]) * d * Math.min(1, 1.15 / l), p[1] + (out[k][1] - p[1]) * d * Math.min(1, 1.15 / l)]; });
    if (!T.far) T.wall(S.skin({ fh, bay: 1.45, gl: 'grey', fr: 'GREY', rgb: 0x8b9093, win: [0, 0.1, 1, 0.95] }), CORE, 20, y0 + n * fh);
    T.balconies(ringAt, base, { y0, fh, n, slab: 0xf0f0ec, t: 0.3, guard: 'glass', glass: [225, 236, 234], far: 6, farN: 20, wall: [226, 229, 227], gl: 'dark' });
    const top = y0 + n * fh; T.wall(S.louvre({ rgb: 0xb9bdbe }), inset(CORE, 1), top, 254, { cap: {} }).bands(0xf0f0ec, inset(CORE, 0.4), [top + 2, 253.2], 0.7, 0.6).wall(S.louvre(), inset(CORE, 7), 254, 258.5, { cap: {} });
    // podium: two-storey shopfronts, frosted glass above with white fins that pick up the ripple
    T.wall(S.shop({ fh: 7, bay: 6.5, rgb: 0x6a6d6f, fr: 'ALU', win: [0.02, 0.05, 0.98, 0.82] }), POD, 0, 7, { skirt: true }).wall(S.curtain({ fh: 4.4, bay: 1.5, gl: 'bluegreen', fr: 'WHITE' }), POD, 7, 20).roof(POD, 20, { style: S.plain(0xdfe0dd, 'metal_panel') }).bands(0xeceeec, POD, [6.7, 13.2, 19.6], 0.7, 0.6); T.fins(0xe9ebea, POD, 7.4, 19.6, 1.5, 0.35, 0.09);
    if (!T.far) { T.lamp(0, 0, 258.5); const E = T.edges(POD); for (const e of E) if (e.L > 18) T.canopy(e, e.L / 2 - 3, e.L / 2 + 3, 5, 2.4); }
  },
});
