// Shangri-La Toronto (James Cheng, 214 m) with Zhang Huan's stainless "Rising" at the University Avenue door. Plan from the City of Toronto 3D massing.
import { tower, S, K, rect, inset } from './_tower_kit.js';
const P = [[-10.8, -16.6], [-14.7, -1], [-15.6, 4.3], [-14.6, 9], [-10.3, 25.1], [-4.6, 26.4], [2.7, 27.2], [10.6, 26.6], [18.2, 23.9], [20.2, 9], [21.5, 3.8], [20.1, -1.5], [17.7, -16.2], [10, -18.3], [2.1, -19.1], [-5.1, -18.3]], CR = [[-10.5, 0.1], [-10.4, 8.4], [-5, 20], [-2.3, 22.6], [8.3, 22.5], [10.9, 19.8], [16, 8], [15.9, -0.2], [10.5, -11.9], [7.8, -14.4], [-2.8, -14.4], [-5.4, -11.7]];
const POD = [[-35.6, -52.5], [-35.4, -39.3], [-14, -39], [-14.6, 26], [10.6, 27.1], [23.1, 10.5], [11.2, -34], [4.9, -52]], PAV = rect(-34.8, 0.5, -21.5, 28);
export default tower({
  id: 'shangri-la', name: 'Shangri-La Toronto', x: 55, z: -725, g: 11.8, foot: [POD, PAV], solid: [[POD, 18], [PAV, 12], [P, 214]],
  info: { built: '2012', architect: 'James KM Cheng', height: 214, text: 'Hotel and residences on University Avenue. Zhang Huan’s stainless steel sculpture Rising twists up the front like a dragon-shaped tree full of doves.' },
  make(T) {
    const g = S.skin({ fh: 3.12, bay: 1.35, gl: 'blue', fr: 'ALU', rgb: 0x9fb0b8, win: [0, 0.2, 1, 1] }), stn = S.punched({ fh: 4.5, bay: 3, layer: 'limestone', rgb: 0xb7ab97, flags: 0, win: [0.1, 0.1, 0.9, 0.9] });
    T.podium(POD, 17, { up: stn, c: 0xb7ab97, layer: 'limestone', shop: S.lobby({ fh: 5.5, bay: 3, fr: 'BRONZE', rgb: 0x6b5a45 }) }).podium(PAV, 12, { up: S.curtain({ fh: 6, gl: 'clear', fr: 'BRONZE' }), c: 0x8d7a60 });
    T.wall(g, P, 17, 205, { cap: {} }).wall(S.curtain({ fh: 4, gl: 'silver' }), CR, 205, 210, { cap: {} }).wall(S.louvre(), inset(CR, 3), 210, 214, { cap: {} });
    const ys = []; for (let y = 32; y < 200; y += 3.12) ys.push(y); const E = T.edges(P); T.stacks(E.filter(e => e.L > 13).map(e => ({ e, s0: e.L * 0.3, s1: e.L * 0.7, d: 1.5 })), ys, { fh: 3.12, slab: 0xd9dbda });
    for (const e of E) if (e.L > 5) T.solid(0xc4ccd0).ebox(e, -0.2, 0.2, 17, 206, 0, 0.35, 0, 'kb'); T.lamp(2, 4, 214);
    if (T.far) return; // Rising: a trunk of polished steel limbs coiling along the lobby wall, birds perched on every twig
    const M = 0xd9dcdd, c = [-27, -9]; let a = [c[0], 0, c[1]]; const pts = []; for (let i = 0; i <= 16; i++) { const t = i / 16, an = t * 7.5, r = 3.6 * Math.sin(t * 3.1) + 0.6; pts.push([c[0] + Math.cos(an) * r, 0.2 + t * 8.6 + Math.sin(t * 14) * 0.5, c[1] - 3 + t * 9 + Math.sin(an) * r * 0.7]); }
    for (let i = 0; i < 16; i++) T.strut(M, pts[i], pts[i + 1], 0.62 - i * 0.028, 'metal_brushed'); for (let i = 2; i < 16; i++) for (let k = 0; k < 3; k++) { const p = pts[i], q = i * 2.4 + k * 2.1, l = 1.5 + ((i * 7 + k * 5) % 5) * 0.28, e = [p[0] + Math.cos(q) * l, p[1] + 0.5 + (k % 2) * 0.7, p[2] + Math.sin(q) * l]; T.strut(M, p, e, 0.14, 'metal_brushed'); const d = [Math.cos(q + 1), Math.sin(q + 1)]; T.strut(0xeef0f0, [e[0] - d[0] * 0.22, e[1] + 0.12, e[2] - d[1] * 0.22], [e[0] + d[0] * 0.26, e[1] + 0.24, e[2] + d[1] * 0.26], 0.17, 'metal_brushed'); T.tri3(S.plain(0xe6e9ea, 'metal_brushed'), [e[0] - d[1] * 0.5, e[1] + 0.45, e[2] + d[0] * 0.5], [e[0] + d[0] * 0.15, e[1] + 0.2, e[2] + d[1] * 0.15], [e[0] - d[0] * 0.15, e[1] + 0.2, e[2] - d[1] * 0.15]).tri3(S.plain(0xe6e9ea, 'metal_brushed'), [e[0] + d[1] * 0.5, e[1] + 0.45, e[2] - d[0] * 0.5], [e[0] - d[0] * 0.15, e[1] + 0.2, e[2] - d[1] * 0.15], [e[0] + d[0] * 0.15, e[1] + 0.2, e[2] + d[1] * 0.15]); }
  },
});
