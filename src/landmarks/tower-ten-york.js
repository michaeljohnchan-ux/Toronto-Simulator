// Ten York (Wallman, 224 m, 65 storeys): a wedge on the triangle between Harbour, York and the Gardiner ramps. Plan from the City of Toronto 3D massing.
import { tower, S, rect, inset } from './_tower_kit.js';
const P = [[-19.7, 1.5], [-18.8, 6.2], [-15.6, 7.8], [-7, 8.3], [-6.8, 11.6], [19.5, 13], [26.9, 11.8], [28.7, 0.9], [26.4, -6.9], [23.4, -15.6], [15.5, -16.1], [-9.4, -7.7]], POD = [[-64, 9.8], [31.7, 14.8], [31.4, -22.2], [-49.9, 4.7]], CROWN = [[-18.7, -0.1], [-17.8, 6.7], [-15.6, 7.7], [24.5, 9.8], [28.7, 0.9], [25.2, -6.7], [21.2, -14.4]], G = [[-28.7, -2.2], [-23.6, 11.9], [28.8, 12.8], [28.4, -20.4]];
export default tower({
  id: 'ten-york', name: 'Ten York', x: 464, z: 156, g: 1.3, foot: [POD], solid: [[G, 20], [P, 224]],
  info: { built: '2019', architect: 'Wallman Architects', height: 224, text: 'A 65-storey flat-iron squeezed between two arms of the Gardiner off-ramp. The blunt prow faces west like the bow of a ship.' },
  make(T) {
    const g = S.skin({ fh: 2.98, bay: 1.4, gl: 'blue', fr: 'LGREY', rgb: 0xcfd4d6, win: [0, 0.18, 1, 1] }), w = S.condo({ fh: 2.98, bay: 1.4, gl: 'bluegreen', fr: 'LGREY', rgb: 0xe3e4e1 });
    T.wall(S.lobby({ fh: 8, bay: 3, win: [0, 0.01, 1, 0.92] }), G, 0, 8, { skirt: true }).wall(S.curtain({ fh: 4.4, gl: 'silver', fr: 'LGREY', rgb: 0xc3c9cb }), POD, 8, 22, { floor: true }).roof(POD, 22, { style: S.plain(0xd9dcdc, 'metal_panel') }).bands(0xe6e8e7, POD, [8, 21.4], 0.8, 0.4);
    for (const [u, v] of [[-52, 7.4], [-42, 5.5], [-42, 9]]) T.column(0xb9b7b1, u, v, -1, 8, 0.7);
    T.wall((i, e) => e.L > 14 ? w : g, P, 22, 212, { cap: {} }); T.wall(g, CROWN, 212, 219); T.loft(g, CROWN, CROWN, 219, (u) => 221.5 + (u + 18) * 0.05).cap(CROWN, 219); T.wall(S.louvre(), inset(CROWN, 5), 219, 224, { cap: {} });
    const ys = []; for (let y = 25; y < 210; y += 2.98) ys.push(y); const E = T.edges(P).filter(e => e.L > 14); T.stacks(E.flatMap(e => [{ e, s0: 1, s1: e.L * 0.36, d: 1.7 }, { e, s0: e.L * 0.64, s1: e.L - 1, d: 1.7 }]), ys, { fh: 2.98, slab: 0xf0f0ec });
    for (const e of T.edges(P)) if (e.L > 5) T.solid(0xeceeec).ebox(e, -0.35, 0.35, 22, 219, 0, 0.45, 0, 'kb'); T.lamp(8, 0, 224);
  },
});
