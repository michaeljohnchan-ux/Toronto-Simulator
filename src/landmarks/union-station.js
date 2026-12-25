// Union Station headhouse (1927). Plan from Overture parts, heights from the 1 m lidar: 229 m front, 22 columns, hall eave 29 m, ridge 34 m above Front St.
import { Kit, frame, surf, winMat, lampMat, Signs, S, PROFILE, lamps } from './_oldtown_kit.js';
const F = frame(516.5, -299.5), Y = 5.3;                 // u east, v south; Y = Front St porch
const N1 = [[-116.5, -26.3], [-102.5, -26.3], [-102.5, -24.7], [-39.9, -24.7]], MID = [[-39.9, -24.7], [-39.9, -28.9], [-25.3, -28.9], [-25.3, -26.4], [25, -26.4], [25, -28.9], [39.6, -28.9], [39.6, -24.2]], N2 = [[39.6, -24.2], [97.3, -24.2], [97.3, -25.8], [112.2, -25.8]];
const SOUTH = [[112.2, 26.5], [39.3, 26], [39.3, 21], [-38.3, 21], [-38.3, 25], [-116.5, 25]];
const OUT = [...N1, ...MID.slice(1), ...N2.slice(1), ...SOUTH];
const COLS = [...[-20.05, -15.7, -11.25, -6.8, -2.4, 2.05, 6.4, 10.85, 15.35, 19.75].map(u => [u, -25.5]), ...[-38.6, -35.2, -29.95, -26.4, 26, 28.9, 34.1, 38.4].map(u => [u, -27.9]), ...[-35.2, -29.95, 28.9, 34.1].map(u => [u, -24.6])];
const mats = (ctx) => { const fl = { color: 0xffd2a0, int: 0.62, y0: 0.2, h: 13 }; return {
  stone: surf(ctx, { ...S.limestone, flood: fl }), trim: surf(ctx, { ...S.limestoneTrim, flood: { ...fl, h: 16 } }), roof: surf(ctx, { ...S.copper, tint: 0x5f7f74, tint2: 0x54736a }), flat: surf(ctx, S.gravel), iron: surf(ctx, S.iron), lamp: lampMat(ctx, 0xffd09a, 5),
  floor: surf(ctx, { mode: 'ashlar', pbr: 'concrete', scale: 4, tint: 0x9d978c, tint2: 0x8d877d, bw: 1.5, bh: 0.75, joint: 0.008, jointCol: 0x55524c, texAmt: 0.4, streak: 0 }) }; };
/** three storeys + attic of office windows on a straight stretch of wall */
function wing(b, L, R, n, { attic = true, base = 0, top = 18.8, w = 1.75, det = true } = {}) {
  b.face(L, R, (k, l) => { const s = l / n, H = []; for (let i = 0; i < n; i++) { const c = (i + 0.5) * s, st = { w, color: 0x4b4a42, depth: 0.42 };
      if (base < 1) H.push({ c, y: 1.75, h: 3.7, cols: 3, rows: 4, sash: 0.62, ...st }); if (base < 7) H.push({ c, y: 7.1, h: 2.75, cols: 3, rows: 3, sash: 0.5, ...st }); H.push({ c, y: 10.45, h: 1.75, cols: 3, rows: 2, sash: 0.5, ...st }); if (attic) H.push({ c, y: 16.15, h: 1.35, cols: 3, rows: 2, ...st, w: w * 0.9 }); }
    k.wall('stone', 0, base, l, top, H); if (det) for (const o of H) { if (o.y < 2) { k.surround('trim', o, 0.24, 0.07); k.slab('trim', o.c, o.y + o.h + 0.24, o.w + 1, 0.22, 0, 0.32); k.sill('trim', o, 0, 0.16, 0.2, 0.3); } else if (o.y < 8) { k.surround('trim', o, 0.2, 0.05); k.sill('trim', o, 0, 0.14, 0.18, 0.26); } else k.sill('trim', o, 0, 0.1, 0.14, 0.1); } });
}
function pavilion(b, L, R, det = true) {                 // Bay / York end blocks: three bays between broad piers
  b.face(L, R, (k, l) => { const H = [], m = l / 2; for (const d of [-3.3, 0, 3.3]) { const st = { c: m + d, w: 1.7, color: 0x4b4a42, depth: 0.55 }; H.push({ ...st, y: 1.75, h: 3.7, cols: 3, rows: 4, sash: 0.62 }, { ...st, y: 7.1, h: 2.75, cols: 3, rows: 3, sash: 0.5 }, { ...st, y: 10.45, h: 1.75, cols: 3, rows: 2 }, { ...st, y: 16.25, h: 1.45, cols: 3, rows: 2 }); }
    k.wall('stone', 0, 0, l, 20.1, H); if (!det) return; for (const o of H) { k.surround('trim', o, 0.22, 0.07); if (o.y < 2) k.slab('trim', o.c, o.y + o.h + 0.22, 2.6, 0.24, 0, 0.36); } for (const x of [1, l - 1]) { k.slab('trim', x, 1.2, 1.5, 11, 0, 0.22); k.slab('trim', x, 12.2, 1.8, 0.45, 0, 0.36); k.slab('trim', x, 1.2, 1.8, 0.5, 0, 0.36); } });
}
async function build({ THREE }, ctx) {
  const b = new Kit(ctx, 1927), sg = new Signs(ctx, 1024, 128), name = sg.text('UNION  STATION', { px: 80, color: 'rgba(58,48,36,.85)', track: 0.16, font: '600 {}px "Trajan Pro", Cinzel, Georgia, "Times New Roman", serif' });
  // wings and end pavilions
  wing(b, [-39.9, -24.7], [-102.5, -24.7], 14); await b.breathe(); wing(b, [97.3, -24.2], [39.6, -24.2], 13); await b.breathe();
  pavilion(b, [-102.5, -26.3], [-116.5, -26.3]); pavilion(b, [112.2, -25.8], [97.3, -25.8]);
  wing(b, [-116.5, -26.3], [-116.5, 25], 11, { top: 19.4 }); wing(b, [112.2, 26.5], [112.2, -25.8], 11, { top: 19.4 }); await b.breathe();
  for (const [L, R] of [[[-102.5, -24.7], [-102.5, -26.3]], [[97.3, -25.8], [97.3, -24.2]]]) b.face(L, R, (k, l) => k.rect('stone', 0, 0, l, 20.1));
  for (const [L, R, n] of [[[-116.5, 25], [-38.3, 25], 17], [[39.3, 26], [112.2, 26.5], 16], [[-38.3, 21], [39.3, 21], 17]]) wing(b, L, R, n, { base: 7, det: false });
  b.face([-38.3, 25], [-38.3, 21], (k, l) => k.rect('stone', 0, 7, l, 18.8)); b.face([39.3, 21], [39.3, 26], (k, l) => k.rect('stone', 0, 7, l, 18.8)); await b.breathe();
  // colonnade: floor, 22 columns, corner piers, back wall with doors and tall windows
  b.prism('floor', [[-40.3, -29.6], [-24.6, -29.6], [-24.6, -27.2], [24.4, -27.2], [24.4, -29.6], [40, -29.6], [40, -21], [-40.3, -21]], -0.6, 0.16);
  for (const [u, v] of COLS) b.column('trim', u, 0.16, v, 12.55, 0.72, 28); await b.breathe();
  for (const [u, v, w, d] of [[-25.4, -25.6, 1.7, 1.6], [25.2, -25.6, 1.7, 1.6], [-39.2, -25.2, 1.4, 1.6], [38.9, -25, 1.4, 1.8]]) { b.box('stone', u, 0.16, v, w, 12.6, d); b.box('trim', u, 0.16, v, w + 0.3, 0.7, d + 0.3); b.box('trim', u, 12.2, v, w + 0.3, 0.5, d + 0.3); }
  b.face([39.6, -21.1], [-39.9, -21.1], (k, l) => { const H = [], at = [...COLS.slice(0, 9).map(c => c[0] + 2.2), -32.5, 31.5, -22.6, 22.2, -37, -27.9, 27.4, 36.3]; for (const u of at) { const c = 39.6 - u, door = Math.abs(u) > 30 && Math.abs(u) < 34 || Math.abs(u) < 5, sm = Math.abs(u) > 34 || (Math.abs(u) > 26 && Math.abs(u) < 29), w = sm ? 1.1 : 2.7;
        H.push({ c, y: door ? 0.17 : 1.2, w, h: door ? 3.9 : 2.9, cols: sm ? 2 : 4, rows: door ? 3 : 2, kind: 1, color: door ? 0x6a4d2a : 0x4b4a42, depth: 0.5 }, { c, y: 5.4, w, h: 5.9, cols: sm ? 2 : 4, rows: 7, kind: 1, color: 0x4b4a42, depth: 0.5 }); }
    k.wall('stone', 0, 0.16, l, 12.7, H); for (const o of H) { k.surround('trim', o, 0.26, 0.09, 0, o.y > 5); if (o.y < 5) k.slab('trim', o.c, o.y + o.h + 0.26, o.w + 1, 0.26, 0, 0.42); } });
  b.face([-39.9, -24.7], [-39.9, -21.1], (k, l) => 0); b.cap('trim', [[-39.9, -28.9], [39.6, -28.9], [39.6, -21], [-39.9, -21]], 12.68, null, true);
  for (let u = -22.3; u < 24; u += 4.42) b.box('trim', u, 12.35, -23.6, 0.5, 0.34, 4.4); for (const u of [-37, -32.5, -28, 27.5, 31.5, 36]) b.turn('lamp', u, -26, [[0, 9.1], [0.28, 9.25], [0.36, 9.6], [0.28, 9.95], [0, 10.05]], 10, { smooth: true }).beam('iron', [u, 10, -26], [u, 12.6, -26], 0.04);
  // central attic block above the entablature
  for (let i = 0; i < MID.length - 1; i++) b.face(MID[i + 1], MID[i], (k, l) => k.rect('stone', 0, 12.7, l, 19.6));
  b.face([25, -26.4], [-25.3, -26.4], (k, l) => { k.sign('sign', name, l / 2, 13.62, 0.95, 0.03); for (let i = 0; i < 11; i++) k.slab('trim', 0.55 + i * (l - 1.1) / 10, 16.1, 0.8, 2.9, 0, 0.16); });
  // entablature, dentils and parapet all round
  const N = [...N1, ...MID.slice(1), ...N2.slice(1)], ends = (p) => [[-116.5, 25], ...p, [112.2, 26.5]], EP = ends(N);
  b.mould('trim', N, 0, PROFILE.plinth, { sx: 0.7, sy: 1.15 }); b.mould('trim', [[-116.5, 25], N1[0]], 0, PROFILE.plinth, { sx: 0.7, sy: 1.15 }); b.mould('trim', [N2[3], [112.2, 26.5]], 0, PROFILE.plinth, { sx: 0.7, sy: 1.15 });
  for (const p of [N1, N2]) b.mould('trim', p, 6.05, PROFILE.band, { sx: 0.22, sy: 0.42 });
  b.mould('trim', EP, 12.7, PROFILE.architrave, { sx: 0.42, sy: 0.85 }); b.mould('trim', EP, 14.55, PROFILE.cornice, { sx: 1.25, sy: 1.2 }); b.dentils('trim', N, 14.72, 0.08, 0.26, 0.28, 0.24, 0.52); await b.breathe();
  b.mould('trim', [...N1.slice(2), ...MID.slice(1, 1)], 18.3, PROFILE.band, { sx: 0.3, sy: 0.6 }); b.mould('trim', MID, 19, PROFILE.band, { sx: 0.34, sy: 0.75 }); b.mould('trim', N2.slice(0, 2), 18.3, PROFILE.band, { sx: 0.3, sy: 0.6 });
  // roofs, light courts, end pavilion pyramids
  const cw = [[-92.8, -9.3], [-41, -9.3], [-41, 3], [-92.8, 3]], ce = [[40.2, -10.1], [58.3, -10.1], [58.3, 3], [40.2, 3]]; b.cap('flat', OUT, 18.1, [cw, ce]);
  for (const [c, y] of [[cw, 9.2], [ce, 6.7]]) { b.cap('flat', c, y); const q = c.slice().reverse(); for (let i = 0; i < 4; i++) { const A = q[i], B = q[(i + 1) % 4]; b.face(B, A, (k, l) => { const n = Math.max(2, Math.round(l / 4.4)), H = []; for (let j = 0; j < n; j++) H.push({ c: (j + 0.5) * l / n, y: 10.6, w: 1.6, h: 2.2, cols: 2, rows: 2, sash: 0.5, color: 0x4b4a42, depth: 0.2 }, { c: (j + 0.5) * l / n, y: 14.6, w: 1.6, h: 2, cols: 2, rows: 2, sash: 0.5, color: 0x4b4a42, depth: 0.2 }); k.wall('stone', 0, y, l, 18.8, H); }); } }
  for (const [x0, z0, x1, z1] of [[-115.6, -25.4, -103.4, -14], [98.2, -24.9, 111.3, -13.5]]) { b.prism('stone', [[x0, z0], [x1, z0], [x1, z1], [x0, z1]], 18.1, 20.1, { cap: false }); b.hip('roof', x0 - 0.3, z0 - 0.3, x1 + 0.3, z1 + 0.3, 20.1, 22.3); b.mould('trim', [[x0 - 0.9, z1], [x0 - 0.9, z0 - 0.9], [x1 + 0.9, z0 - 0.9], [x1 + 0.9, z1]], 19.4, PROFILE.band, { sx: 0.3, sy: 0.7 }); }
  for (const [u, v, w, h, d] of [[-70, 14, 9, 2.4, 5], [-24, 17, 6, 1.6, 4], [86, 12, 11, 3, 5], [85, 0, 6, 2, 3], [70, -16, 4, 1.6, 3], [-60, -17, 5, 1.4, 3], [52, 16, 4, 2, 4]]) b.box('flat', u, 18.1, v, w, h, d);
  // the Great Hall clerestory: lunettes, set-back ledge, hipped copper roof, 4-storey arched end windows
  const side = (L, R) => b.face(L, R, (k, l) => { const H = []; for (let i = 0; i < 7; i++) H.push({ c: (i + 0.5) * l / 7, y: 20.1, w: 6.2, h: 4.4, arch: 3.1, cols: 6, rows: 4, kind: 1, color: 0x3d4a44, depth: 0.7, seg: 16 }); k.wall('stone', 0, 18, l, 26.1, H); for (const o of H) { k.surround('trim', o, 0.35, 0.1); k.keystone('trim', o, 0, 0.5, 0.8, 0.2); } });
  side([39.5, -20.5], [-40.3, -20.5]); side([-40.3, 12.5], [39.5, 12.5]);
  for (const [L, R, y] of [[[-40.3, -20.5], [-40.3, 12.5], 9], [[39.5, 12.5], [39.5, -20.5], 6.6]]) b.face(L, R, (k, l) => { const o = { c: l / 2, y: 9.6, w: 11, h: 15.2, arch: 5.5, cols: 10, rows: 14, kind: 1, color: 0x3d4a44, depth: 0.9, seg: 22 }; k.wall('stone', 0, y, l, 26.1, [o]); k.surround('trim', o, 0.6, 0.18); k.keystone('trim', o, 0, 0.8, 1.2, 0.3); });
  const ring = (g) => [[-40.3 + g, -20.5 + g], [39.5 - g, -20.5 + g], [39.5 - g, 12.5 - g], [-40.3 + g, 12.5 - g]];
  b.mould('trim', ring(0), 25.2, PROFILE.cornice, { closed: true, sx: 0.7, sy: 0.95 }); b.cap('flat', ring(0), 26.1); b.prism('stone', ring(3), 26.1, 29.1, { cap: false }); b.mould('trim', ring(3), 28.3, PROFILE.cornice, { closed: true, sx: 0.8, sy: 0.9 }); b.hip('roof', -37.6, -17.8, 36.8, 9.8, 29.2, 34.2);
  // glass moat canopies either side of the plaza
  for (const [x0, x1, z0, z1] of [[-102.2, -45.2, -37, -25.4], [42.6, 97, -36.2, -25]]) { const n = 19, w = (x1 - x0) / n, ya = 0.62, yb = 1.15, m = z0 + 3.2; b.box('floor', (x0 + x1) / 2, -0.4, z0 + 0.2, x1 - x0, 0.85, 0.4); for (const x of [x0 + 0.2, x1 - 0.2]) b.box('floor', x, -0.4, (z0 + z1) / 2, 0.4, 1.2, z1 - z0);
    for (let i = 0; i < n; i++) { const a = x0 + i * w, c = a + w, g = { cols: 1, rows: 1, kind: 3, color: 0x8b9092 }; b.winq([c, ya, z0 + 0.4], [a, ya, z0 + 0.4], [a, yb, m], [c, yb, m], w, 3, g); b.winq([c, yb, m], [a, yb, m], [a, yb + 0.12, z1], [c, yb + 0.12, z1], w, z1 - m, { ...g, rows: 3 }); } }
  for (const u of [-1, 38, -40]) { b.turn('iron', u, -17 + (u === -1 ? 0 : 0), [[0.16, u === -1 ? 34 : 26], [0.05, u === -1 ? 43 : 34], [0.12, u === -1 ? 43.1 : 34.1], [0, u === -1 ? 43.3 : 34.3]], 8); }
  await b.breathe();
  return b.finish({ ...mats(ctx), sign: sg.mat() }, winMat(ctx, { lit: 0.35 }), F);
}
function buildFar({ facade }, ctx) {
  const b = new Kit(ctx), M = mats(ctx); b.prism('f', OUT, 0, 18.8, { cap: 'flat' }); b.prism('stone', [[-40.3, -20.5], [39.5, -20.5], [39.5, 12.5], [-40.3, 12.5]], 18, 26.1); b.prism('stone', [[-37.3, -17.5], [36.5, -17.5], [36.5, 9.5], [-37.3, 9.5]], 26, 29.2, { cap: false }); b.hip('roof', -37.6, -17.8, 36.8, 9.8, 29.2, 34.2);
  for (const [u, v] of COLS.slice(0, 18)) b.cyl('trim', u, 0, v - 0.6, 0.75, 0.65, 12.6, 8);
  return b.finish({ ...M, f: facade({ floor: 4.4, bay: 4.4, frame: [1.6, 2.6], spandrel: 0.1, glass: 0x20282b, wall: 0xb9ae98, reflect: 0.2, metal: 0, rough: 0.9, litRatio: 0.35 }) }, null, F);
}
const moat = [F.rect(-102.2, -37, -45.2, -25), F.rect(42.6, -36.2, 97, -24.5)];
export default {
  id: 'union-station', name: 'Union Station', x: F.cx, z: F.cz, y: Y, near: 900, footprint: F.poly(OUT), hide: { building: moat, tree: moat, furniture: [F.poly(OUT), ...moat] }, build, buildFar,
  info: { built: '1915 to 1927', architect: 'Ross & Macdonald, Hugh G. Jones, John M. Lyle', height: 34, text: 'Canada\'s busiest railway station. The Front Street colonnade has 22 limestone columns, each 12 m tall; behind them the Great Hall rises 27 m under a Guastavino tile vault.' },
  solids: [{ poly: F.poly([[-116.5, -26.3], [-102.5, -26.3], [-102.5, -24.7], [-39.9, -24.7], [-39.9, -21.1], [39.6, -21.1], [39.6, -24.2], [97.3, -24.2], [97.3, -25.8], [112.2, -25.8], ...SOUTH]), y0: -2, y1: Y + 18.8 }, ...COLS.map(([u, v]) => ({ poly: F.rect(u - 0.85, v - 0.85, u + 0.85, v + 0.85), y0: 0, y1: Y + 12.5 })), ...moat.map(poly => ({ poly, y0: 0, y1: Y + 1.2 }))],
  floors: [{ poly: F.rect(-40, -29.4, 39.8, -21), y: Y + 0.16 }],
};
