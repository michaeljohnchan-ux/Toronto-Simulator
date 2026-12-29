// Fairmont Royal York (1929). Heights from lidar: podium 20.6 m, wings 59/62.4 m, shoulders 85 m, tower 96 m, copper roof to 122 m above Front St.
import { Kit, frame, surf, winMat, lampMat, Signs, S, PROFILE, lamps } from './_oldtown_kit.js';
const F = frame(447, -380), Y = 5.3, POD = [[-81.5, -32.5], [66, -32.5], [66, 27.5], [-81.5, 27.5]];
const FL = 3.32, floors = (a, b) => { const o = []; for (let y = a; y + 2.4 < b; y += FL) o.push(y); return o; };
const R = (a, b, c, d) => [[a, b], [c, b], [c, d], [a, d]];
const mats = (ctx) => ({ stone: surf(ctx, { ...S.limestone, tint: 0xf6ead4, tint2: 0xe2d4ba, flood: { color: 0xffcf9a, int: 0.55, y0: 0, h: 15 } }), trim: surf(ctx, { ...S.limestoneTrim, flood: { color: 0xffcf9a, int: 0.5, y0: 0, h: 20 } }),
  crown: surf(ctx, { ...S.limestone, tint: 0xf6ead4, tint2: 0xe2d4ba, flood: { color: 0xffd9a8, int: 0.8, y0: 80, h: 30 } }), roof: surf(ctx, { ...S.copper, flood: { color: 0xd8ffe8, int: 0.5, y0: 95, h: 30 } }), flat: surf(ctx, S.gravel), iron: surf(ctx, { ...S.iron, tint: 0x3a2f22 }), lamp: lampMat(ctx, 0xffd09a, 4), base: surf(ctx, { mode: 'ashlar', pbr: 'concrete', scale: 4, tint: 0x4b4744, tint2: 0x413d3b, bw: 1.6, bh: 0.8, rough: 0.35, joint: 0.006, jointCol: 0x222222 }) });
/** walls of one block; sides 'nesw' to draw. crownY: top arcade + corbelled parapet */
function block(b, r, y0, y1, sides, { k = 'stone', step = 2.95, parapet = 2.2, top = 'flat' } = {}) {
  const [u0, v0, u1, v1] = r, E = { n: [[u1, v0], [u0, v0]], w: [[u0, v0], [u0, v1]], s: [[u0, v1], [u1, v1]], e: [[u1, v1], [u1, v0]] }, ys = floors(y0 + 1.1, y1 - 5.4);
  for (const s of sides) b.face(E[s][0], E[s][1], (q, l) => { const n = Math.max(1, Math.round(l / step)); q.flatWall(k, 0, y0, l, y1, n, ys, 1.25, 1.85, { color: 0x6b6a5c });
    const w = l / n; for (let i = 0; i < n; i++) { q.win((i + 0.5) * w - 0.68, y1 - 4.9, 1.36, 2.9, 0.02, { cols: 2, rows: 3, sash: 0.4, arch: -1, color: 0x6b6a5c }); } for (let i = 0; i <= n; i += 2) q.slab('trim', Math.min(l - 0.35, Math.max(0.35, i * w)), y1 - 5.6, 0.6, 5.6, 0, 0.28);
    q.slab('trim', l / 2, y1 - 5.9, l, 0.4, 0, 0.35); });
  const path = { n: [[u0, v0], [u1, v0]], e: [[u1, v0], [u1, v1]], s: [[u1, v1], [u0, v1]], w: [[u0, v1], [u0, v0]] }; for (const s of sides) { b.mould('trim', path[s], y1 - 1.0, PROFILE.cornice, { sx: 0.75, sy: 0.9 }); b.dentils('trim', path[s], y1 - 1.7, 0, 0.35, 0.75, 0.42, 1.0); b.dentils('trim', path[s], y1, -0.35, 1.1, 0.9, 0.4, 1.9, { bottom: false }); }
  b.cap(top, R(...r), y1 - 0.1);
}
function podium(b) {
  const ab = { kind: 1, color: 0x3a3228 };
  b.face([-81.5, 27.5], [66, 27.5], (q, l) => { const n = 25, s = l / n, H = []; for (let i = 0; i < n; i++) { const c = (i + 0.5) * s, d = i >= 7 && i <= 9; if (i === 8 || i === 7 || i === 9) H.push({ c, y: 0.12, w: 4.4, h: 5.6, cols: 4, rows: 3, depth: 0.7, ...ab, color: 0x7a5a28 }); else H.push({ c, y: 0.9, w: 4.1, h: 4.6, cols: 3, rows: 2, depth: 0.5, ...ab });
      H.push({ c, y: 7.3, w: 3.1, h: 6.6, arch: 1.55, cols: 4, rows: 5, depth: 0.7, seg: 12, kind: d || i % 3 ? 1 : 0, color: 0x3d3a30 }); H.push({ c: c - 1.25, y: 15.4, w: 1.35, h: 2.3, cols: 2, rows: 2, sash: 0.5, color: 0x6b6a5c, depth: 0.3 }, { c: c + 1.25, y: 15.4, w: 1.35, h: 2.3, cols: 2, rows: 2, sash: 0.5, color: 0x6b6a5c, depth: 0.3 }); }
    q.wall('stone', 0, 0, l, 20.6, H); for (const o of H) { if (o.arch) { q.surround('trim', o, 0.3, 0.12); q.keystone('trim', o, 0, 0.45, 0.8, 0.25); q.sill('trim', o, 0, 0.35, 0.3, 0.4); } else if (o.y > 10) q.sill('trim', o); else { q.surround('trim', o, 0.22, 0.08); } }
    // bronze entrance canopy
    const c = 8.5 * s; q.slab('iron', c, 5.0, 3 * s + 1, 0.7, 0, 4.6); q.slab('lamp', c, 4.94, 3 * s, 0.06, 0.4, 4.3); for (let i = 0; i <= 12; i++) q.slab('trim', c - 8.6 + i * 1.43, 5.1, 0.1, 0.5, 4.55, 4.66); q.sign('sign', b.sgS, c, 5.12, 0.46, 4.67);
    for (let i = 0; i <= n; i++) q.slab('base', Math.min(l - 0.4, Math.max(0.4, i * s)), 0, 0.9, 1.1, 0, 0.14); for (const i of [6.5, 10.5]) { q.slab('iron', i * s, 3, 0.1, 1.3, 0.1, 0.35); q.at(i * s, 0, 0.5, 0, 1, () => q.turn('lamp', 0, 0, [[0.1, 2.9], [0.24, 3.1], [0.26, 3.8], [0.1, 4]], 8)); } });
  for (const [L, Q] of [[[66, 27.5], [66, -32.5]], [[-81.5, -32.5], [-81.5, 27.5]], [[66, -32.5], [-81.5, -32.5]]]) b.face(L, Q, (q, l) => { const n = Math.round(l / 5.9), s = l / n; q.rect('stone', 0, -1, l, 20.6); for (let i = 0; i < n; i++) { const c = (i + 0.5) * s; q.win(c - 2, 1, 4, 4.3, 0.02, { cols: 3, rows: 2, arch: -1, ...ab }); q.win(c - 1.5, 7.3, 3, 5.6, 0.02, { cols: 4, rows: 5, arch: -1, color: 0x3d3a30 }); for (const d of [-1.25, 1.25]) q.win(c + d - 0.67, 15.4, 1.35, 2.3, 0.02, { cols: 2, rows: 2, sash: 0.5, arch: -1, color: 0x6b6a5c }); } });
  const p = POD; b.mould('trim', p, 6.15, PROFILE.band, { closed: true, sx: 0.35, sy: 0.6 }); b.mould('trim', p, 14.4, PROFILE.band, { closed: true, sx: 0.3, sy: 0.5 }); b.mould('trim', p, 18.6, PROFILE.cornice, { closed: true, sx: 0.8, sy: 1 }); b.dentils('trim', p, 18.2, 0, 0.3, 0.4, 0.3, 0.7, { closed: true }); b.cap('flat', p, 19.7);
}
function tower(b, far) {                                 // central tower, turrets, copper chateau roof, rooftop sign
  const r = [-46, -13.5, -13.5, 8.8]; far ? b.prism('crown', R(...r), 84, 96.2) : block(b, r, 84, 96.2, 'nesw', { k: 'crown', step: 3.1 });
  const e = [-44.3, -11.8, -15.2, 7.1]; b.hip('roof', ...e, 96, 109.5, 5.6, 'roof'); b.hip('roof', e[0] + 5.6, e[1] + 5.6, e[2] - 5.6, e[3] - 5.6, 109.5, 115.5, 3.2, 'roof'); b.box('roof', -29.7, 114.6, -2.4, 13, 1.6, 1.6);
  for (const [u, v] of [[-45.2, -12.7], [-14.3, -12.7], [-45.2, 8], [-14.3, 8]]) { b.turn('crown', u, v, [[1.2, 88], [2.1, 90.5], [2.1, 99.5], [2.5, 99.9], [2.5, 100.5]], far ? 6 : 12); b.turn('roof', u, v, [[2.4, 100.5], [1.1, 104], [0, 108]], far ? 6 : 12); }
  if (far) return; for (const [z, d, x] of [[7.1, 1, 0], [-11.8, -1, 0]]) for (let i = 0; i < 5; i++) { const u = -40.5 + i * 5.4; b.at(u, 0, z - d * 0.6, d > 0 ? 0 : Math.PI, 1, () => { b.box('crown', 0, 96.2, -1.2, 2.3, 4.2, 2.6); b.win(-0.65, 97.2, 1.3, 2.3, 0.13, { cols: 2, rows: 2, sash: 0.5, arch: -1, color: 0x6b6a5c }); b.gable('roof', 'crown', -1.15, -4, 1.15, 0.1, 100.4, 102.4, { alongZ: true, over: 0.2 }); }); }
}
async function build(lib, ctx) {
  const b = new Kit(ctx, 1929), sg = new Signs(ctx, 1024, 256); const nm = sg.text('ROYAL YORK', { px: 120, color: '#ff3a26', track: 0.12, font: '800 {}px "Helvetica Neue", Arial, sans-serif' }); b.sgS = sg.text('THE ROYAL YORK', { px: 60, color: '#e9c987', track: 0.1 });
  podium(b); await b.breathe(); const o = { top: 'flat' };
  for (const [a, c, ss] of [[-81.5, -62.5, ['new', 'nesw', 'esw']], [1.5, 21, ['new', 'nesw', 'esw']], [45.5, 65.5, ['new', 'nesw', 'esw']]]) { block(b, [a, -32.3, c, -20.5], 19.7, 59, ss[0], o); block(b, [a, 19, c, 27.3], 19.7, 59, ss[2], o); await b.breathe(); block(b, [a, -20.5, c, 19], 19.7, 62.4, ss[1].replace(/[ns]/g, ''), o);
    for (const [v, s] of [[-20.5, 'n'], [19, 's']]) b.face(...(s === 'n' ? [[c, v], [a, v]] : [[a, v], [c, v]]), (q, l) => q.rect('stone', 0, 58.5, l, 62.4)); await b.breathe(); }
  block(b, [21, -10.5, 45.5, 9], 19.7, 61.3, 'ns', o); await b.breathe(); block(b, [-62.5, -10.5, 1.5, 8.8], 19.7, 85, 'ns', o); for (const [L, Q] of [[[-62.5, -10.5], [-62.5, 8.8]], [[1.5, 8.8], [1.5, -10.5]]]) b.face(L, Q, (q, l) => q.flatWall('stone', 0, 62, l, 85, 6, floors(63.4, 84), 1.25, 1.85, { color: 0x6b6a5c }));
  await b.breathe(); block(b, [-38.5, -32.3, -19.8, -10.5], 19.7, 87.5, 'new', o); tower(b); await b.breathe();
  // red rooftop letters on their steel frame, facing north and south
  for (const [L, Q] of [[[-46, 9.4], [-13.5, 9.4]], [[-13.5, -14.1], [-46, -14.1]]]) b.face(L, Q, (q, l) => { q.sign('sign', nm, l / 2, 97.4, 5, 0.4); for (let i = 0; i < 12; i++) q.slab('iron', 1.6 + i * (l - 3.2) / 11, 96, 0.12, 6.6, 0.1, 0.2); for (const y of [97.4, 99.8, 102.2]) q.slab('iron', l / 2, y, l - 3, 0.1, 0.1, 0.2); });
  for (const [u, v, w, d, y, h] of [[-72, 0, 8, 12, 62.3, 3.4], [11, -4, 9, 10, 62.3, 3.6], [55, 2, 9, 14, 62.3, 3.2], [-52, -20, 9, 7, 19.7, 3.5], [-6, -20, 9, 7, 19.7, 3.4], [33, -20, 12, 6, 19.7, 2], [-30, 18, 24, 5, 19.7, 1.4]]) b.box('stone', u, y, v, w, h, d, 0, { top: 'flat' });
  b.turn('iron', -29.7, -2.4, [[0.14, 116], [0.05, 122]], 6);
  lamps(ctx, 'ry', F, Y, [[-31, 4.6, 30.5, 60, 14], [-26, 4.6, 30.5, 60, 14], [-36, 4.6, 30.5, 60, 14]]);
  return b.finish({ ...mats(ctx), sign: sg.mat({ glow: 3.2, day: 0.25 }) }, winMat(ctx, { lit: 0.42 }), F);
}
function buildFar({ facade }, ctx) {
  const b = new Kit(ctx), f = 'f', c = { cap: 'flat' }; b.prism(f, POD, -1, 20, c); for (const [a, d] of [[-81.5, -62.5], [1.5, 21], [45.5, 65.5]]) { b.prism(f, R(a, -32.3, d, 27.3), 19, 59.5, c); b.prism(f, R(a, -20.5, d, 19), 59, 62.8, c); }
  b.prism(f, R(21, -10.5, 45.5, 9), 19, 61.3, c); b.prism(f, R(-62.5, -10.5, 1.5, 8.8), 19, 85.5, c); b.prism(f, R(-38.5, -32.3, -19.8, -10), 19, 88, c); tower(b, true);
  return b.finish({ ...mats(ctx), f: facade({ floor: FL, bay: 2.95, frame: [1.4, 1.7], spandrel: 0.05, glass: 0x1c2224, wall: 0xb9ad97, reflect: 0.2, metal: 0, rough: 0.9, litRatio: 0.4 }) }, null, F);
}
export default { id: 'royal-york', name: 'Fairmont Royal York', x: F.cx, z: F.cz, y: Y, near: 800, footprint: F.poly(POD), build, buildFar, solids: [{ poly: F.poly(POD), y0: 0, y1: Y + 20 }, { poly: F.rect(-81.5, -32.3, -62.5, 27.3), y0: 20, y1: Y + 62 }, { poly: F.rect(1.5, -32.3, 21, 27.3), y0: 20, y1: Y + 62 }, { poly: F.rect(45.5, -32.3, 65.5, 27.3), y0: 20, y1: Y + 62 }, { poly: F.rect(-62.5, -10.5, 45.5, 9), y0: 20, y1: Y + 61 }, { poly: F.rect(-46, -32, -13.5, 9), y0: 20, y1: Y + 96 }],
  info: { built: '1929', architect: 'Ross & Macdonald with Sproatt & Rolph', height: 124, text: 'The grand railway hotel opposite Union Station was the tallest building in the British Empire when it opened. Its stepped limestone mass ends in a green copper chateau roof.' } };
