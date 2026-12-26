/** Massey Hall (Sidney Badgley, 1894; KPMB renewal 2021): red brick hall on Shuter Street with glazed passerelles along both sides and the Allied Music Centre behind.
 *  Plan and heights from the City 3D massing 2026 (ridge y 41, passerelles 1.9 m deep, y 20-29). Grid frame, see _yonge_lib.js. */
import { Kit, W, Wp, rect, grow, signAtlas, glow } from './_yonge_lib.js';
import { mats, win, arch, gable, slab, marquee } from './_yonge_heritage.js';
const [X, Z] = W(992, -1016), D = { id: 'massey-hall', x: X, z: Z }, N = -1045.4, HALL = rect(973.8, 1009.9, N, -1003), MUSIC = rect(973.9, 1009.9, -1005, -985), LOW = rect(980, 1009.9, -985, -969);
async function make(lib, ctx, far) {
  await ctx.terrain.load(0, -1); await ctx.terrain.load(0, -2); const K = new Kit(lib, ctx, D), b = K.b, G = ctx.heightAt(...W(992, -1048));
  const M = mats(lib, ctx, { pass: lib.facade({ floor: 4.4, bay: 1.35, glass: 0x7f9ba3, wall: 0xb9a88c, spandrel: 0.06, frame: [0.12, 0.06], litRatio: 1, litColor: 0xffc27a, seed: 3 }), music: lib.facade({ floor: 4.6, bay: 1.35, glass: 0x4d5f66, wall: 0x7a4a3c, spandrel: 0.32, litRatio: 0.6, seed: 9 }), neon: glow(ctx, 0xff3020, 3.4, 0.9), board: glow(ctx, 0x1a1410, 0.2, 0.1) });
  K.prism('brick', HALL, 9, 31.5, { cap: 'roof' }); gable(K, 'slate', 'brick', 973.8, 1009.9, -1036, -1003, 31.5, 9.5, 'b'); K.prism('brick', rect(983.9, 999.9, N - 0.5, -1034), 9, 34.8, { cap: false }); gable(K, 'slate', 'brick', 983.9, 999.9, N - 0.5, -1030, 34.8, 6, 'b');
  K.prism('music', MUSIC, 9, 61.5, { cap: 'roof' }).prism('music', LOW, 9, 45.8, { cap: 'roof' }).prism('panel', rect(982, 1003, -1002, -989), 61.5, 64.6, { cap: 'roof' });
  for (const [a0, a1] of [[971.9, 973.8], [1009.9, 1012]]) K.prism('pass', rect(a0, a1, -1036, -995), 19.8, 29.1, { cap: 'panel', floor: 'panel' });
  if (far) return K.finish(M);
  const n = N - 0.5;
  // Shuter Street front: stone base, red doors, three great arches, pediment
  slab(K, 'stone', 'N', N, 973.7, 1010, G - 2, G + 5.1, 0, 0.62); slab(K, 'trim', 'N', N, 973.5, 1010.2, G + 5.1, G + 5.6, 0, 0.95);
  for (const a of [986.6, 991.9, 997.2]) { K.face('red', 'N', n - 0.16, a - 1.25, a + 1.25, G + 0.05, G + 3); for (const s of [-0.62, 0.62]) { K.face('win', 'N', n - 0.19, a + s - 0.38, a + s + 0.38, G + 1.2, G + 2.6); slab(K, 'gold', 'N', n, a + s * 0.12 - 0.04, a + s * 0.12 + 0.04, G + 1, G + 1.7, 0.15, 0.25); } K.face('win', 'N', n - 0.16, a - 1.25, a + 1.25, G + 3.1, G + 4.4); slab(K, 'trim', 'N', n, a - 1.55, a - 1.25, G, G + 4.5, 0, 0.32); slab(K, 'trim', 'N', n, a + 1.25, a + 1.55, G, G + 4.5, 0, 0.32); slab(K, 'trim', 'N', n, a - 1.7, a + 1.7, G + 4.4, G + 4.8, 0, 0.4); slab(K, 'granite', 'N', n, a - 2, a + 2, G - 1, G + 0.12, 0, 1.4);
    arch(K, 'N', n, a, 3.1, G + 7, G + 14.6, { bars: 2, t: 0.36 }); }
  for (const a of [978.6, 1005.2]) { K.face('red', 'N', N - 0.66, a - 1, a + 1, G + 0.05, G + 2.9); arch(K, 'N', N, a, 2.2, G + 7, G + 11.6, { bars: 1 }); win(K, 'N', N, a, 2.2, G + 13, G + 15.4); }
  for (const a of [984.2, 989.25, 994.55, 999.6, 974.3, 1009.4]) { const o = a > 983 && a < 1000 ? n : N; slab(K, 'brick', 'N', o, a - 0.5, a + 0.5, G + 5.6, a > 983 && a < 1000 ? 33.6 : 30.6, 0, 0.35); slab(K, 'trim', 'N', o, a - 0.65, a + 0.65, (o === n ? 33.6 : 30.6), (o === n ? 34.2 : 31), 0, 0.5); }
  slab(K, 'trim', 'N', n, 983.4, 1000.4, 34.2, 34.95, 0, 0.8); slab(K, 'trim', 'N', N, 973.4, 983.9, 31, 31.7, 0, 0.6); slab(K, 'trim', 'N', N, 999.9, 1010.3, 31, 31.7, 0, 0.6);
  b.beam('trim', [983.4, 34.9, n - 0.3], [991.9, 41.1, n - 0.3], 0.7, 0.55); b.beam('trim', [1000.4, 34.9, n - 0.3], [991.9, 41.1, n - 0.3], 0.7, 0.55); arch(K, 'N', n, 991.9, 2.2, 35.8, 38.6, { bars: 1 });
  const S = signAtlas(ctx, [{ t: 'MASSEY HALL', font: '700 92px Georgia, serif', track: 10 }, { t: 'MASSEY HALL', k: 'red', color: '#ff4a38', track: 4 }, { t: 'TONIGHT  8 PM' }]); M.sign = S.mat; K.text(S, 'MASSEY HALL', 'N', n - 0.12, 991.9, G + 15.3, 1.15);
  marquee(K, S, 'N', n, 985, 998.8, G + 4.95, 1.5, 2.2, 'red'); for (const s of [G + 5.05, G + 6.35]) slab(K, 'neon', 'N', n, 985.1, 998.7, s, s + 0.06, 2.24, 2.32);
  // long sides: brick piers and arched windows below and above the glass passages
  for (const [dir, pos] of [['E', 1009.9], ['W', 973.8]]) for (let i = 0; i < 9; i++) { const q = -1042 + i * 4.6; if (q > -1005) break; arch(K, dir, pos, q, 1.9, G + 1.5, G + 5, { bars: 1, t: 0.2 }); slab(K, 'brick', dir, pos, q + 1.9, q + 2.7, G, 31.2, 0, 0.3); } for (const [dir, pos] of [['E', 1009.9], ['W', 973.8]]) slab(K, 'trim', dir, pos, -1045.4, -1003, 30.9, 31.6, 0, 0.5);
  for (const [a0, a1] of [[971.9, 973.8], [1009.9, 1012]]) { const a = a0 < 990 ? a0 + 0.2 : a1 - 0.2; for (const q of [-1035.5, -1025.5, -1015.5, -1005.5, -995.5]) b.beam('panel', [a, G - 0.5, q], [a, 19.8, q], 0.24, 0.24); K.box('tube', a0 + 0.5, a0 + 0.65, 19.74, 19.8, -1035, -996); }
  K.face('shop', 'E', 1009.95, -1003, -970, G - 0.3, G + 4.1); K.lamp(992, G + 4.4, -1050, 0xffc080, 110, 18).lamp(992, G + 9, -1053, 0xffd8a8, 220, 24).lamp(1015, 24, -1015, 0xffc890, 90, 20).lamp(969, 24, -1015, 0xffc890, 90, 20); return K.finish(M);
}
export default { id: 'massey-hall', name: 'Massey Hall', x: X, z: Z, y: 0, near: 700, far: 6000, info: { built: '1894', architect: 'Sidney Badgley; KPMB Architects (2021)', height: 27, text: 'Toronto\'s best-loved concert hall, given to the city by Hart Massey. The 2021 renewal wrapped it in glass passerelles.' },
  hide: { building: [HALL, MUSIC, LOW].map(Wp), sign: [HALL, MUSIC].map(p => Wp(grow(p))), tree: [Wp(HALL)] }, solids: [HALL, MUSIC, LOW, rect(983.9, 999.9, N - 0.5, -1034)].map(p => ({ poly: Wp(p), y0: 5, y1: 60 })), build: (l, c) => make(l, c, false), buildFar: (l, c) => make(l, c, true) };
