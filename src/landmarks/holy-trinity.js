/** Church of the Holy Trinity (Henry Bowyer Lane, 1847), Trinity Square: buff brick Gothic Revival with two octagonal west turrets, hemmed in by the Eaton Centre.
 *  Plan, ridge (y 32.6) and turret height (y 40.8) from the City 3D massing 2026 and lidar. Grid frame, see _yonge_lib.js. */
import * as THREE from 'three';
import { Kit, W, Wp, rect, grow, signAtlas } from './_yonge_lib.js';
import { mats, win, arch, gable, slab } from './_yonge_heritage.js';
const [X, Z] = W(803, -1160), D = { id: 'holy-trinity', x: X, z: Z }, NAVE = rect(783.4, 825, -1171.8, -1155), CROSS = rect(808, 818, -1176.5, -1149.3), VEST = rect(817.4, 825.8, -1155, -1142.3), TUR = [[780.9, -1169.2], [780.9, -1157.6]];
const oct = (a, q, r) => Array.from({ length: 8 }, (_, i) => [a + Math.cos((i + 0.5) * Math.PI / 4) * r, q + Math.sin((i + 0.5) * Math.PI / 4) * r]);
async function make(lib, ctx, far) {
  await ctx.terrain.load(0, -2); const K = new Kit(lib, ctx, D), b = K.b, G = ctx.heightAt(...W(776, -1163.4)), M = mats(lib, ctx, { stained: lib.facade({ floor: 0.9, bay: 0.42, glass: 0x4a5c70, wall: 0x2a2620, spandrel: 0.03, frame: [0.06, 0.05], litRatio: 0.8, litColor: 0xffb060, seed: 33 }) }), mid = -1163.4;
  K.prism('yellow', NAVE, 12, 27.8, { cap: false }).prism('yellow', CROSS, 12, 27.4, { cap: false }).prism('yellow', VEST, 12, 21.5, { cap: 'roof' }); gable(K, 'slate', 'yellow', 783.4, 825, -1172.2, -1154.6, 27.8, 4.8, 'a'); gable(K, 'slate', 'yellow', 808, 818, -1176.9, -1148.9, 27.4, 4.4, 'b');
  for (const [a, q] of TUR) { K.prism('yellow', oct(a, q, 2.15), 12, 38.2, { cap: 'trim' }); K.prism('slate', oct(a, q, 2.0), 38.2, 40.9, { topScale: 0.03, cap: false }); } if (far) return K.finish(M);
  const o = { k: 'stained', pointed: true };
  // west front between the turrets
  const P = 783.4; arch(K, 'W', P, mid, 5, G + 4.6, G + 12.6, { ...o, bars: 3, t: 0.4 }); arch(K, 'W', P, mid, 2.6, G + 0.1, G + 3.9, { k: 'red', pointed: true, bars: 1 }); slab(K, 'granite', 'W', P, mid - 2.2, mid + 2.2, G - 1, G + 0.12, 0, 2.2); slab(K, 'trim', 'W', P, -1171.8, -1155, G + 4, G + 4.3, 0, 0.3);
  for (const s of [-1, 1]) b.beam('trim', [P - 0.2, 27.8, mid + s * 8.8], [P - 0.2, 32.9, mid], 0.45, 0.5); for (let i = -6; i <= 6; i++) { const q = mid + i * 1.05, y = 32.9 - Math.abs(i) * 0.61; K.box('yellow', P - 0.35, P + 0.3, y, y + 0.75, q - 0.3, q + 0.3); }
  for (const [a, q] of TUR) { for (const y of [G + 4, 27.6, 33.2, 37.8]) K.prism('trim', oct(a, q, 2.32), y, y + 0.32, { floor: true }); for (let i = 0; i < 8; i++) { const t = i * Math.PI / 4, c = Math.cos(t), s = Math.sin(t), r = 2.02; b.push(new THREE.Matrix4().makeTranslation(a + c * r, 0, q + s * r).multiply(new THREE.Matrix4().makeRotationY(-t))); for (const [y0, y1] of [[33.9, 37.2], [28.6, 32.2]]) K.face('black', 'E', 0, -0.32, 0.32, y0, y1); if (c < 0.5) K.face('stained', 'E', 0, -0.25, 0.25, G + 6, G + 10); K.box('yellow', -0.18, 0.22, 38.2, 39.3, -0.4, 0.4); b.pop(); } }
  // buttressed nave, tall lancets, transept ends
  for (const [dir, pos] of [['N', -1171.8], ['S', -1155]]) { for (let i = 0; i < 9; i++) { const a = 786.2 + i * 4.75; if (a < 807 || a > 819) if (!(dir === 'S' && a > 817)) arch(K, dir, pos, a, 1.55, G + 3, G + 9.8, { ...o, t: 0.2 }); const c = a + 2.37; if (c < 807.5 || (c > 818.5 && c < 825)) { if (dir === 'S' && c > 817) continue; slab(K, 'yellow', dir, pos, c - 0.4, c + 0.4, G - 1, G + 7, 0, 1.1); slab(K, 'yellow', dir, pos, c - 0.35, c + 0.35, G + 7, G + 10.6, 0, 0.6); slab(K, 'trim', dir, pos, c - 0.45, c + 0.45, G + 7, G + 7.25, 0, 1.15); } } slab(K, 'trim', dir, pos, 783.4, 808, 27.3, 27.8, 0, 0.45); slab(K, 'trim', dir, pos, 783.4, 808, G + 1, G + 1.3, 0, 0.18); }
  for (const [dir, pos] of [['N', -1176.5], ['S', -1149.3]]) { arch(K, dir, pos, 813, 3.6, G + 4, G + 11.6, { ...o, bars: 2, t: 0.3 }); for (const a of [808.4, 817.6]) slab(K, 'yellow', dir, pos, a - 0.45, a + 0.45, G - 1, G + 11.6, 0, 0.8); const e = dir === 'N' ? -1177 : -1148.8; for (const s of [-1, 1]) b.beam('trim', [813 + s * 5.2, 27.4, e], [813, 31.95, e], 0.35, 0.4); }
  arch(K, 'E', 825, mid, 4.4, G + 4.5, G + 12, { ...o, bars: 3, t: 0.35 }); win(K, 'E', 825.8, -1148.5, 1.2, G + 1.6, G + 4, 'stained');
  const S = signAtlas(ctx, [{ t: 'CHURCH OF THE HOLY TRINITY', font: '400 88px Georgia, serif', color: '#e8dcc0' }]); M.sign = S.mat; K.box('black', 776.2, 776.35, G + 0.5, G + 1.7, -1177.4, -1171).text(S, 'CHURCH OF THE HOLY TRINITY', 'W', 776.17, -1174.2, G + 0.95, 0.42);
  K.lamp(774, G + 5, mid, 0xffcf94, 90, 18).lamp(796, G + 4, -1150, 0xffcf94, 60, 16); return K.finish(M);
}
const P = [NAVE, CROSS, VEST, rect(778.6, 783.4, -1171.4, -1155.4)];
export default { id: 'holy-trinity', name: 'Church of the Holy Trinity', x: X, z: Z, y: 0, near: 500, far: 3000, info: { built: '1847', architect: 'Henry Bowyer Lane', height: 25, text: 'An anonymous gift from England on condition that its pews be free forever. Parishioners forced the Eaton Centre to be built around it.' },
  hide: { building: P.map(Wp), sign: P.map(p => Wp(grow(p, 1.5))), tree: P.map(Wp) }, solids: P.map(p => ({ poly: Wp(p), y0: 8, y1: 40 })), build: (l, c) => make(l, c, false), buildFar: (l, c) => make(l, c, true) };
