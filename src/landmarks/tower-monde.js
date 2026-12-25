// Monde (Moshe Safdie, 150 m) on Sherbourne Common. Plan from the City of Toronto 3D massing; its balconies step in and out in a random-looking checkerboard.
import { tower, S, inset, rect } from './_tower_kit.js';
const POD = [[-18.9, -42.4], [-2.7, 52.6], [20.6, 48.4], [4.3, -46]], MID = [[-18.5, -35.8], [-1.7, 46.8], [16.6, 46.3], [4.6, -39.9]], P = [[-18, -35.4], [-5.8, 2.3], [6.3, 0.2], [4.7, -39.4]], P0 = [[-19.3, -35.2], [-12.4, 3.4], [6.8, 0.1], [0, 0]].slice(0, 3).concat([[5.2, -39.2]]);
export default tower({
  id: 'monde', name: 'Monde', x: 1773, z: -415, g: 2.1, foot: [POD], solid: [[POD, 22], [MID, 39], [P0, 150]],
  info: { built: '2020', architect: 'Safdie Architects', height: 150, text: 'Moshe Safdie, who designed Habitat 67, gave this waterfront tower balconies that jut and recede like its stacked cubes.' },
  make(T) {
    T.podium(POD, 21, { up: S.condo({ fh: 3.6, gl: 'grey', fr: 'LGREY', rgb: 0xe4e3dd }), c: 0xe4e3dd }).shaft(MID, { y0: 21, h: 40, top: 1, d: 1.6, slab: 0xf2f1ec }); const w = S.condo({ fh: 2.98, gl: 'grey', fr: 'LGREY', rgb: 0xe2e1da }); T.wall(w, P0, 40, 141, { cap: {} }).wall(S.louvre(), rect(-14, -34, 2, -8), 141, 150, { cap: {} });
    const ys = []; for (let y = 43; y < 138; y += 2.98) ys.push(y); T.stacks(T.edges(P0).flatMap((e, k) => { const n = Math.max(2, Math.round(e.L / 6.5)); return Array.from({ length: n }, (_, j) => ({ e, s0: e.L * j / n + 0.5, s1: e.L * (j + 1) / n - 0.3, d: j % 2 ? 2.4 : 1.7, skip: (i) => ((i >> 1) + j + k) % 3 === 0 })); }), ys, { fh: 2.98, slab: 0xf4f3ee, guard: 'glass' }); T.lamp(-6, -20, 150);
  },
});
