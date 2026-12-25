// Jarvis and Charles group: X Condominium, X2 and Couture. Plans and heights from the City of Toronto 3D massing.
import { tower, S, rect, inset } from './_tower_kit.js';
const X = [[1.7, -15], [1.7, -2.7], [3.5, -2.6], [3.5, 10.1], [1.8, 10.1], [2, 22.5], [25.2, 22.3], [25.2, 12.2], [23.5, 12.2], [23.4, -5], [25.1, -5], [24.9, -15.2]], XP = [[-28, -8.8], [-27.8, 13], [2, 12.8], [4.8, 19.7], [22.4, 19.5], [22.1, -12.3], [4.5, -12.2]];
const X2 = [[-31.5, -15.2], [-31.4, -6.1], [-29.6, -6.3], [-29.5, 6.4], [-31.3, 6.3], [-31.3, 15.4], [-0.9, 15.1], [-0.9, 6], [-2.8, 6.2], [-2.9, -6.5], [-1, -6.3], [-1.1, -15.4]], X2P = rect(-29.5, -13.2, 27.8, 14.8), CO = [[-15.4, -16], [-15.4, -11.1], [-13.9, -11.1], [-12.7, 10], [-15.1, 10], [-14.9, 24.1], [9.6, 23.7], [8.1, 13.3], [7.6, -10.6], [9, -16.1]], COP = [[-15.5, -22.4], [-14.9, 20.9], [16.3, 20.5], [15.8, -16.1], [9.7, -22.8]];
const one = (id, name, x, z, g, P, POD, h, built, text, black) => tower({
  id, name, x, z, g, foot: [POD, P], solid: [[POD, 13], [P, h]], info: { built, architect: id === 'couture' ? 'Core Architects' : 'Wallman Architects', height: h, text },
  make(T) {
    const F = black ? 0x26292c : 0xe9e9e4, w = S.condo({ fh: 2.95, bay: 1.5, gl: black ? 'dark' : 'bluegreen', fr: black ? 'BLACK' : 'LGREY', rgb: black ? 0x303437 : 0xdedfdb });
    T.podium(POD, 13, { up: S.punched({ fh: 4, bay: 3, layer: black ? 'granite_black' : 'brick_buff', rgb: black ? 0x3a3c3e : 0xb9a98e, win: [0.1, 0.12, 0.9, 0.9], flags: 0 }), c: F }); T.wall(w, P, 13, h - 10, { cap: {} });
    // projecting frames in the manner of Mies: steel-dark mullion piers, with balconies held between them
    const E = T.edges(P), long = E.filter(e => e.L > 11); for (const e of long) { const n = Math.max(2, Math.round(e.L / 6)); if (!T.far || black) for (let i = 0; i <= n; i++) { const s = 0.3 + (e.L - 0.6) * i / n; T.solid(F).ebox(e, s - 0.25, s + 0.25, 13, h - 9, 0, 0.5, 0, 'kb'); } }
    const ys = []; for (let y = 19; y < h - 15; y += 2.95) ys.push(y); T.stacks(long.map(e => ({ e, s0: 0.6, s1: e.L - 0.6, d: 1.6, skip: (i) => i % 9 === 8 })), ys, { fh: 2.95, slab: black ? 0xbfc1c0 : 0xf0f0ec, glass: black ? [150, 158, 162] : [204, 218, 218] });
    T.bands(F, P, [13, h - 10], 0.8, 0.5).wall(S.louvre({ rgb: black ? 0x3d4144 : 0x9a9fa1 }), inset(P, 2.4), h - 10, h, { cap: {} }).lamp(P.reduce((a, p) => a + p[0] / P.length, 0), 3, h);
  },
});
export default [one('x-condos', 'X Condominium', 469, -3072, 39.4, X, XP, 137, '2010', 'A dark, Mies-inspired tower at Charles and Jarvis.', true), one('x2-condos', 'X2 Condominiums', 482, -3015, 39, X2, X2P, 160, '2015', 'The taller, equally dark sibling of X Condominium.', true), one('couture', 'Couture', 463, -3124, 40.1, CO, COP, 137, '2015', 'A pale 42-storey neighbour of the two X towers.', false)];
