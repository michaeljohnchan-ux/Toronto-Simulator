// Southcore: Telus House (Sweeny Sterling Finlayson) and the two Residences of Maple Leaf Square. From the City of Toronto 3D massing.
import { tower, S, rect, inset } from './_tower_kit.js';
const TL = [[-5, -42], [-6, -36], [-5.9, -7.4], [-4.7, -2.4], [58.3, -2.9], [59.3, -7.7], [59.1, -37.7], [58, -42.5]];
const A = [[-0.2, -37.8], [0.1, -17.4], [-1.3, -17.3], [-1.2, -10.2], [27.2, -12], [30.8, -34.4], [18.9, -40], [18.9, -38.1]], B = [[-30, 17.5], [-29.8, 35.3], [-31.3, 35.3], [-31.1, 46.5], [-4.4, 47.6], [-3.3, 18.6]], MP = [[-32, -38.6], [-31.1, 47.9], [-4.1, 47.5], [30, 35.5], [22, 11], [-11.8, 12], [-12.1, -11], [39.1, -11.4], [43.5, -27.4], [30.1, -39.8]];
export default [tower({
  id: 'telus-house', name: 'Telus House', x: 475, z: -78, g: 1.9, foot: [TL], solid: [[TL, 122]],
  info: { built: '2009', architect: 'Sweeny Sterling Finlayson &Co', height: 122, text: 'The office block that started the Southcore boom south of the rail corridor. Glass fins and a double skin wrap its corners.' },
  make(T) {
    const g = S.curtain({ fh: 4, bay: 1.5, gl: 'bluegreen', fr: 'LGREY', rgb: 0xa9b8bb }), h = S.curtain({ fh: 4, bay: 1.5, gl: 'silver', fr: 'LGREY', rgb: 0xc3cbcd });
    T.wall(S.lobby({ fh: 9, bay: 3 }), inset(TL, 2), 0, 9, { skirt: true }).wall((i, e) => e.L > 40 ? g : h, TL, 9, 116, { floor: true }).roof(TL, 116).wall(S.louvre(), rect(6, -34, 48, -11), 116, 122, { cap: {} });
    for (const e of T.edges(TL)) if (e.L > 25) { T.solid(0xdfe6e7).ebox(e, 0.2, 0.7, 9, 118, 0, 1.3, 0, 'kb'); T.solid(0xdfe6e7).ebox(e, e.L - 0.7, e.L - 0.2, 9, 118, 0, 1.3, 0, 'kb'); } T.bands(0xe4e9e9, TL, [9, 36.6, 115.6], 0.9, 0.5); for (let u = 0; u <= 54; u += 9) T.column(0xb9bdbd, u, -4.2, -1, 9, 0.55).column(0xb9bdbd, u, -40.5, -1, 9, 0.55); T.lamp(27, -22, 122);
  },
}), tower({
  id: 'maple-leaf-square', name: 'Residences of Maple Leaf Square', x: 515, z: -10, g: 1.8, foot: [MP, A], solid: [[MP, 34], [A, 180], [B, 172]],
  info: { built: '2010', architect: 'KPMB, Page + Steele', height: 180, text: 'Two residential towers over the square where crowds gather to watch the Leafs and Raptors on the big screen.' },
  make(T) {
    T.podium(MP, 34, { up: S.curtain({ fh: 4.2, bay: 1.6, gl: 'grey', fr: 'GREY' }), gf: 7, c: 0xc9cdcd });
    for (const [P, h, s] of [[A, 180, 0], [B, 172, 2]]) T.shaft(P, { y0: 34, h, top: 9, d: 1.5, wall: S.condo({ gl: 'bluegreen', fr: 'LGREY', rgb: 0xd8dad7 }), slab: 0xeeeeea, skip: (k) => (k + s) % 4 === 0, glass: [198, 216, 218] });
  },
})];
