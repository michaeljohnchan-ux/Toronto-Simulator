// TD Terrace, 160 Front Street West (Adrian Smith + Gordon Gill, 240 m), from the City of Toronto 3D massing: it swells to storey 35 and draws in to a curved, sloping top.
import { tower, S, rect, inset } from './_tower_kit.js';
const POD = [[-31, -48.6], [-30.4, 38.7], [35.3, 40], [34, -4.7], [3.9, -4.5], [3.2, -49.1]], R = (a, b, v0, v1) => [[a, v0], [a, v1], [b, v1], [b, v0]];
export default tower({
  id: 'td-terrace', name: 'TD Terrace', x: 190, z: -311, g: 6.3, foot: [POD], solid: [[POD, 26], [R(-33, 32, -5, 39), 216], [R(-28, 4, -2, 37), 240]],
  info: { built: '2024', architect: 'Adrian Smith + Gordon Gill', height: 240, text: 'A bowed glass office tower across Front Street from the convention centre, with gardens notched into its upper floors.' },
  make(T) {
    const g = S.curtain({ fh: 4.2, bay: 1.5, gl: 'blue', fr: 'LGREY', rgb: 0xa7b6bf }); T.podium(POD, 26, { up: S.curtain({ fh: 5, bay: 1.7, gl: 'grey', fr: 'GREY' }), c: 0xbdb7ac, layer: 'limestone', gf: 9, shop: S.lobby({ fh: 9, bay: 3 }) });
    const L = [[26, 29.5, 0], [55, 32, 0], [84, 34, 0], [128, 34.6, 0], [170, 33.4, 0], [196, 31.5, 0], [214, 29, 1]].map(([y, w]) => [y, R(-w + 0, w - 0.4, -5 - (w - 29) * 0.15, 38.4 + (w - 29) * 0.15)]);
    for (let i = 0; i + 1 < L.length; i++) T.loft(g, L[i][1], L[i + 1][1], L[i][0], L[i + 1][0]); const C = L[6][1]; T.cap(C, 214).loft(g, C, C, 214, (u) => 218 + 20 * Math.max(0, Math.min(1, (22 - u) / 40)));
    T.loft(g, R(-29, 4, -3, 37), R(-29, -8, -3, 37), 214, 236).cap(R(-29, -8, -3, 37), 236).wall(S.louvre(), R(-26, -12, 4, 30), 236, 240, { cap: {} });
    for (const [q, u] of [[0, -1], [3, 1]]) for (let i = 0; i + 1 < L.length; i++) for (const k of [q, q ? 2 : 1]) { const a = L[i][1][k], b = L[i + 1][1][k]; T.strut(0xe3e8ea, [a[0], L[i][0], a[1]], [b[0], L[i + 1][0], b[1]], 0.6); } T.bands(0xdfe5e7, L[1][1], [55], 0.8, 0.4).lamp(-18, 17, 240);
  },
});
