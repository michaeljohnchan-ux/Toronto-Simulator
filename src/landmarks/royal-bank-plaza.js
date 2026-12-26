// Royal Bank Plaza (WZMH / Boris Zerafa, 1976-79): two triangular towers in glass coated with 24-carat gold, and the banking hall between them. Plan and heights: City 3D Massing 2026.
import { fin, S, K, F, rect, inset, outset, plaza, doors, planter, bench, beacons } from './_fin_kit.js';
import { goldGlass } from './_fin_materials.js';
const Gd = 6, GOLD = 0x8a6420;
// outline of each tower; every 12.2 m the wall throws out a pointed prism, and between them the bays are folded into shallow pleats
const spike = (a, b, n, o = {}) => { const L = Math.hypot(b[0] - a[0], b[1] - a[1]), d = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], m = [d[1], -d[0]], p = (s, q) => [a[0] + d[0] * s + m[0] * q, a[1] + d[1] * s + m[1] * q], out = []; for (let k = 0; k <= n; k++) { const s = L * k / n; if (k || !o.first) out.push(p(s - (k ? 1.5 : 0), 0)); if (k || !o.first) out.push(p(s, 1.5)); if (k < n) { out.push(p(s + 1.5, 0)); const w = L / n - 3; out.push(p(s + 1.5 + w / 3, .75), p(s + 1.5 + w * 2 / 3, .75)); } } return out; };
const diag = (a, b, n) => { const o = []; for (let k = 0; k < n; k++) { const x0 = a[0] + (b[0] - a[0]) * k / n, y0 = a[1] + (b[1] - a[1]) * k / n, x1 = a[0] + (b[0] - a[0]) * (k + 1) / n, y1 = a[1] + (b[1] - a[1]) * (k + 1) / n; o.push([x0, y0], [(x0 + x1) / 2 + (o.f || 1) * .0 + (y1 - y0) * .16, (y0 + y1) / 2 - (x1 - x0) * .16]); } o.push(b); return o; };
const SO = [...spike([37.1, -4.8], [37.3, 56.4], 5), ...spike([37.3, 56.4], [-11.7, 56.4], 4), ...spike([-11.7, 56.4], [-11.8, 44], 1), [-11.8, 40.3], [-18.2, 40.2], ...diag([-18.2, 38.4], [29.7, -11.3], 9), [31.6, -11.3], [31.6, -4.8]];
const NO = [...spike([-36.2, -4.8], [-36.2, -53.4], 4), ...spike([-36.2, -53.4], [12.6, -53.5], 4), [12.6, -48.2], [19.1, -48.3], ...diag([19.1, -46.6], [-29.1, 1.7], 9), [-31, 1.7], [-31, -4.8]];
const AT = [[19.1, -47.4], [27, -35], [27, -9], [-16.5, 37], [-28, 26], [-27, 0]], POD = [[-38, 5], [-16, 6], [-16, 40], [-36, 50], [-56, 50], [-56, 5]];
export default fin({
  id: 'royal-bank-plaza', name: 'Royal Bank Plaza', x: 556, z: -450, seed: 31, foot: [SO, NO, AT], solid: [[SO, 180], [NO, 118], [AT, 57]],
  info: { built: '1979', architect: 'Boris Zerafa, WZMH Architects', height: 180, text: 'The 14,000 windows are coated with about 70 kg (2,500 oz) of pure gold, which reflects heat and lights up like a lamp at sunset.' },
  signs: [{ t: 'RBC', u: 6, v: 58.3, y: 173.5, h: 5, face: 'S', color: 0xffffff }, { t: 'RBC', u: 39.4, v: 26, y: 173.5, h: 5, face: 'E', color: 0xffffff }, { t: 'RBC', u: -12, v: -55.6, y: 112, h: 4.2, face: 'N', color: 0xffffff }, { t: 'ROYAL BANK PLAZA', u: 13, v: 58.2, y: 15.2, h: .8, face: 'S', color: 0xffe2a0 }],
  lights: [[13, 61, 13, 60, 22, 0xffc870], [30, 61, 13, 60, 22, 0xffc870], [-4, 61, 13, 60, 22, 0xffc870], [42, 28, 13, 50, 20, 0xffc870], [42, 6, 13, 50, 20, 0xffc870], [33, -24, 13, 60, 22, 0xffc870], [-12, -58, 14, 50, 20, 0xffc870], [-24, 20, 13, 50, 20, 0xffc870]],
  make(T) {
    const lob = S.lobby({ fh: 9, bay: 1.52, win: [0, 0, 1, .97], rgb: GOLD, gl: 'gold', fr: 'BRONZE' });
    for (const [r, y] of [[SO, 180.4], [NO, 118.2]]) { T.wall(lob, r, 3, 14.6); T.wall(S.plain(0x6d4f1c, 'metal_brushed'), r, 14.6, 15.4); T.cap(r, y - .6, { c: 0x7e7a70 }); const p = inset(r === SO ? [[30, 4], [30, 48], [-4, 48], [-4, 36]] : [[-30, -14], [-30, -47], [6, -47], [6, -42]], 1); T.wall(S.louvre({ rgb: 0x7a6232 }), p, y - .6, y + 3); T.cap(p, y + 3); }
    // banking hall: ten-storey glazed roof box on slim columns
    T.wall(S.lobby({ fh: 13, bay: 3, win: [0, 0, 1, 1], gl: 'clear', fr: 'BRONZE', rgb: GOLD }), AT, 3, 40.4); T.soffit(outset(AT, .4), 40.4); T.cap(outset(AT, .4), 58, { kind: K.SKYLIGHT, c: 0x8a8272 });
    beacons(T, [[37, 56], [37, -4], [-11, 56], [-18, 40]], 180.4); beacons(T, [[-36, -53], [12, -53]], 118.2);
    if (T.far) return; const Y = 6.3; T.wall(S.lobby({ fh: 5, bay: 3, gl: 'clear', fr: 'BRONZE', rgb: 0x8b7a5a }), POD, 3, 11.4); T.cap(POD, 11.4, { kind: K.GREEN, layer: 'grass', c: 0x7b935a }); T.bands(0x8b7340, POD, [10.8], .6, .3); doors(T, 13, 57, 'S', 5.4, 4, 0x8b6b2e); doors(T, 37.6, 26, 'E', 5.6, 3, 0x8b6b2e); doors(T, -12, -55, 'N', 7, 3, 0x8b6b2e);
    for (const v of [-22, -30]) planter(T, 31, v - 2, 36, v + 2, Y, .5, 0x8d8577);
  },
  // the gold skin itself: a metallic mirror, which the city's window shader cannot do
  extra({ MeshBuilder }, ctx, g) { const b = new MeshBuilder(); for (const [r, y0, y1] of [[SO, 15.4, 180.4], [NO, 15.4, 118.2], [outset(AT, .4), 40.4, 58]]) b.prism('g', r, y0, y1, { cap: false }); g.add(b.build({ g: goldGlass(ctx) })); },
});
