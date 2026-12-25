// Eau du Soleil, Humber Bay Shores (Zeidler): two towers with sail-shaped crowns. Plan and heights from the City of Toronto 3D massing.
import { tower, S, inset, outset } from './_tower_kit.js';
const P1 = [[-81.4, -26.5], [-55.1, -2.8], [-22.6, 23.9], [-9.4, 7.2], [-19, -0.3], [3.5, -37.5], [-16.7, -52.2], [-43, -76.1]], P2 = [[-9, 21], [35.4, 71.9], [80.5, 23.7], [47.9, -1.9], [26, 25.9], [10, 24]], A = [[-51, -8.2], [-26.8, 10.8], [-7.7, -13.6], [-31.8, -32.6]], B = [[26.2, 26], [50.3, 44.9], [70.2, 23], [44.6, 2.6]];
export default tower({
  id: 'eau-du-soleil', name: 'Eau du Soleil', x: -7420, z: 2264, g: 6.2, foot: [P1, P2], solid: [[P1, 12], [P2, 12], [A, 226], [B, 176]],
  info: { built: '2019', architect: 'Zeidler Partnership', height: 228, text: 'The tallest pair on the Humber Bay shore, with crowns cut like sails to face Lake Ontario.' },
  make(T) {
    for (const P of [P1, P2]) T.podium(P, 12, { up: S.condo({ gl: 'bluegreen', fr: 'LGREY', rgb: 0xe4e4df }), c: 0xe2e2dc, gf: 5 });
    for (const [P, step, h, top] of [[A, 30, 200, 227], [B, 28, 156, 177]]) { const big = outset(P, 4.2); T.shaft(big, { y0: 12, h: step + 14, top: 3, d: 1.5, slab: 0xf2f2ee });
      T.shaft(P, { y0: step + 14, h, top: 4, d: 1.45, slab: 0xf2f2ee, wall: S.condo({ gl: 'bluegreen', fr: 'LGREY', rgb: 0xdcdedb }), glass: [190, 214, 220] });
      const q = inset(P, 1), g = S.skin({ fh: 3.1, bay: 1.5, gl: 'blue', fr: 'WHITE', rgb: 0xdde3e6, win: [0, 0.12, 1, 1] }), [ax, az] = q[0], [bx, bz] = q[1], L = Math.hypot(bx - ax, bz - az), H = top - h, t = (u, v) => Math.max(0, Math.min(1, ((u - ax) * (bx - ax) + (v - az) * (bz - az)) / L / L)), fine = []; const N = T.far ? 3 : 10;
      q.forEach((p, i) => { const r = q[(i + 1) % 4]; for (let k = 0; k < N; k++) fine.push([p[0] + (r[0] - p[0]) * k / N, p[1] + (r[1] - p[1]) * k / N]); }); T.loft(g, fine, fine, h - 1, (u, v) => h + 3 + (H - 3) * Math.sin(t(u, v) * Math.PI / 2) ** 1.4); T.cap(q, h - 1); T.wall(S.louvre(), inset(q, 5), h - 1, h + 7, { cap: {} });
      if (!T.far) for (const [a, b] of [[q[0], q[1]], [q[3], q[2]]]) for (let k = 0; k < 10; k++) { const f = (s) => [a[0] + (b[0] - a[0]) * s, h + 3 + (H - 3) * Math.sin(s * Math.PI / 2) ** 1.4, a[1] + (b[1] - a[1]) * s]; T.strut(0xf3f4f2, f(k / 10), f((k + 1) / 10), 0.7); } T.lamp(q[1][0], q[1][1], top + 0.5); }
  },
});
