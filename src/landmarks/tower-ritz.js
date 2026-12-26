// Ritz-Carlton Toronto (Kohn Pedersen Fox, 210 m): the south face leans in to storey 20 and flares out again to a sheared crown. Profile sampled from the City of Toronto 3D massing.
import { tower, S, rect, inset } from './_tower_kit.js';
const POD = rect(-23.4, -36.6, 22.6, 31.4), SV = [[68, 26.8], [84, 24.5], [100, 24.9], [140, 26.6], [160, 27.5], [189, 28.6]], R = (v) => [[-22.8, 1.3], [22.4, 1], [22.8, v - 0.4], [-22.8, v]];
export default tower({
  id: 'ritz-carlton', name: 'The Ritz-Carlton, Toronto', x: -8, z: -305, g: 7.9, foot: [POD], solid: [[POD, 30], [R(27), 205]],
  info: { built: '2011', architect: 'Kohn Pedersen Fox', height: 210, text: 'A glass tower that narrows at the waist and flares toward the top, with the hotel below and residences above.' },
  make(T) {
    const g = S.skin({ fh: 3.55, bay: 1.5, gl: 'blue', fr: 'LGREY', rgb: 0xaebbc2, win: [0, 0.2, 1, 1] }), s = S.condo({ fh: 3.55, bay: 1.5, gl: 'bluegreen', fr: 'LGREY', rgb: 0xcfd3d3 });
    T.podium(POD, 30, { up: S.curtain({ fh: 5, bay: 1.7, gl: 'bluegreen', fr: 'LGREY', rgb: 0xb9b2a3 }), c: 0xc2baaa, layer: 'limestone', gf: 6, shop: S.lobby({ fh: 6, bay: 3 }) }); T.wall(g, R(31.4), 30, 68, { cap: {} });
    for (let i = 0; i + 1 < SV.length; i++) { const [y0, a] = SV[i], [y1, b] = SV[i + 1]; T.loft((k) => k % 2 ? s : g, R(a), R(b), y0, y1); }
    // crown: the front slab ends in a sloping glass blade, the rear slab stands higher
    const top = R(28.6); T.cap(top, 189); T.loft(g, [[-22.8, 10.7], [22.6, 10.4], [22.8, 28.2], [-22.8, 28.6]], [[-22.8, 10.7], [22.6, 10.4], [22.8, 28.2], [-22.8, 28.6]], 189, (u, v) => 203 - (v - 10.5) * 0.76); T.wall(g, rect(-22.8, 1.2, 22.4, 4), 189, 210, { cap: {} }).wall(S.louvre(), rect(-20, 4, 20, 10), 189, 199, { cap: {} });
    const ys = []; for (let y = 72; y < 186; y += T.far ? 28.4 : 3.55) ys.push(y); if (!T.far) for (const e of T.edges(R(24.5))) if (Math.abs(e.dz) > 0.9) T.stacks([{ e, s0: 5, s1: 11, d: 1.2 }, { e, s0: 13, s1: 19, d: 1.2 }], ys, { fh: 3.55 }); T.lamp(0, 2.5, 210); if (!T.far) T.canopy(T.edges(POD).find(e => e.dx > 0.9 || e.dx < -0.9), 16, 30, 5.2, 4, 0x8a7a60);
  },
});
