// Ontario Legislative Building and the Queen's Park monuments. Massing, roof planes and dome positions from the City of Toronto 3D Massing 2026 model; statue positions from OpenStreetMap.
import { Kit, stone, glass, lamp, frame, row, rect, ngon } from './_midtown_kit.js';
const X = -415, Z = -2214, ANG = 0.3238, toW = frame(ANG, X, Z), W = (p) => p.map(([e, s]) => toW(e, s)), G = 33;
const T = { k: 'trim', w: 0.38, p: 0.14 }, T2 = { k: 'trim', w: 0.6, p: 0.22 }, SL = { k: 'trim', h: 0.28 };
// one storey rhythm of the long ranges: basement, square-headed ground floor, arched main floor, arcaded top floor
const bays = (L, n, o = {}) => { const a = [], m = o.m ?? 1.2, sp = (L - 2 * m) / n; for (let i = 0; i < n; i++) { const u = m + sp * (i + 0.5), w = Math.min(2.5, sp * 0.52); a.push({ u, y: 34.6, w: w * 0.8, h: 1.7, arch: 'seg', depth: 0.5, seg: 4 }, { u, y: 37.7, w, h: 3.9, depth: 0.6, sill: SL, trim: { k: 'trim', w: 0.3, p: 0.1 }, mull: { k: 'trim', n: 2, w: 0.22, tr: [2.7] } }, { u, y: 43.4, w: w * 1.12, h: 4.9, arch: 'round', depth: 0.7, sill: SL, trim: T2, mull: { k: 'trim', n: 2, w: 0.22, tr: [3.3] } }); for (const d of [-0.3, 0.3]) a.push({ u: u + d * w * 1.15, y: 49.7, w: w * 0.48, h: 2.5, arch: 'round', depth: 0.45, seg: 6 }); } return a; };
const range = (k, a, b, n, y1 = 53.1, o) => { const L = Math.hypot(b[0] - a[0], b[1] - a[1]); k.wall('stone', a, b, 29, y1, { open: n ? bays(L, n, o) : [], top: o?.top }); };
const courses = (k, P, top = 53.1) => { for (const [y, h, p] of [[36.9, 0.35, 0.22], [42.5, 0.3, 0.16], [48.9, 0.25, 0.14]]) k.band('trim', P, y, h, p, 'slate'); k.dentils('trim', P, top - 1.15, 0.6, 0.4, 0.3, 0.62); k.band('trim', P, top - 0.55, 0.55, 0.42, 'slate'); };
// gabled front; a,b as wall(), eave y, peak y
const gable = (k, a, b, y, peak, open, o = {}) => { const L = Math.hypot(b[0] - a[0], b[1] - a[1]); k.wall('stone', a, b, o.y0 ?? 29, y, { open, top: [[L, y], [L / 2, peak], [0, y]] }); if (!k.lod) { const n = [-(b[1] - a[1]) / L, (b[0] - a[0]) / L], O = [a[0], 0, a[1]], U = [(b[0] - a[0]) / L, 0, (b[1] - a[1]) / L]; k.strip('trim', O, U, [0, 1, 0], [[L + 0.3, y - 0.4], [L / 2, peak], [-0.3, y - 0.4]], 0.55, 0.3); k.ball('trim', a[0] + U[0] * L / 2 + n[0] * 0.1, peak + 1, a[1] + U[2] * L / 2 + n[1] * 0.1, 0.35, 0.8, 0.35, 7, 6); } };
const chimney = (k, e, s, y0, y1, w = 1.8, d = 1.1) => { k.box('stone', e, y0, s, w, y1 - y0, d); k.box('trim', e, y1, s, w + 0.4, 0.5, d + 0.4); };

function centre(k) {
  const P = rect(-17.4, 0, 18.2, 48.9);
  // ---- south front between the towers: three giant arches over the carriage porch, blind arcade, gable
  const f = []; for (const u of [4.4, 9.8, 15.2]) f.push({ u: u, y: 45.6, w: 3.7, h: 11.6, arch: 'round', depth: 1.1, trim: { k: 'trim', w: 0.65, p: 0.3, inner: 0.3 }, sill: SL, mull: { k: 'trim', n: 3, w: 0.2, tr: [4.4, 8.6] } }); f.push(...row(11, 1.4, 18.2, { y: 59.4, w: 0.95, h: 3.4, arch: 'round', depth: 0.5, seg: 6, fill: 'dark' }));
  k.wall('stone', [-9.4, 48.9], [10.2, 48.9], 29, 65.4, { open: f }); k.band('trim', rect(-9.4, 40, 10.2, 48.9), 58.3, 0.45, 0.3, 'slate'); k.dentils('trim', rect(-9.4, 40, 10.2, 48.9), 64.2, 0.7, 0.4, 0.35, 0.45); k.band('trim', rect(-9.4, 40, 10.2, 48.9), 64.9, 0.5, 0.45, 'slate');
  k.wall('stone', [18.2, 48.9], [18.2, 0], 29, 65.4, { open: [...row(5, 13, 38, { y: 55, w: 2, h: 6.4, arch: 'round', depth: 0.6, trim: T }), ...row(3, 38.5, 48, { y: 43.4, w: 1.6, h: 5, arch: 'round', depth: 0.6, trim: T })] }); k.wall('stone', [-17.4, 0], [-17.4, 48.9], 29, 65.4, { open: [...row(5, 11, 36, { y: 55, w: 2, h: 6.4, arch: 'round', depth: 0.6, trim: T }), ...row(3, 1, 10.5, { y: 43.4, w: 1.6, h: 5, arch: 'round', depth: 0.6, trim: T })] });
  k.wall('stone', [18.2, 0], [-17.4, 0], 29, 65.4, { open: row(7, 9, 26.6, { y: 54, w: 1.6, h: 7, arch: 'round', depth: 0.6, trim: T }) });
  k.dentils('trim', P, 64.3, 0.6, 0.4, 0.3, 0.5); k.band('trim', P, 64.9, 0.5, 0.35, 'slate');
  k.cap('slate', P, 65.42);
  // great hipped roof with its flat ridge, copper cresting and dormers
  k.prism('slate', rect(-16.6, 0.8, 17.4, 48.1), 65.4, 88.6, { topPoly: rect(-2.9, 25.6, 3.7, 28.2), cap: 'copper' }); if (!k.lod) { for (let i = 0; i < 12; i++) k.cyl('copper', -2.9 + i * 0.6, 88.6, 25.7, 0.06, 0.02, 1.3, 4); for (let i = 0; i < 12; i++) k.cyl('copper', -2.9 + i * 0.6, 88.6, 28.1, 0.06, 0.02, 1.3, 4); k.limb('copper', [0.4, 88.6, 27], [0.4, 101, 27], 0.12, 0.05); k.box('flag', 1.9, 98.6, 27, 2.8, 1.5, 0.05); }
  for (const [s, y, d] of [[1, 70, 15], [-1, 70, 15]]) for (const z0 of [14, 27, 40 - 6]) k.dormer('copper', 'copper', 0.4 + s * (15.2 - 0.0), y - 1.6, z0, 2.2, 2.2, 4, s * Math.PI / 2, { ww: 1.3 });
  gable(k, [-2.9, 48.95], [3.7, 48.95], 68.3, 73.2, [{ u: 3.3, y: 66.6, w: 2.4, h: 3.6, arch: 'round', depth: 0.5, trim: T, mull: { k: 'trim', n: 3, w: 0.16 } }], { y0: 65 }); k.roof('slate', -2.9, 38.5, 3.7, 48.7, 68.3, 4.9, { axis: 'z', eave: 0.2 }); k.quad('stone', [3.7, 62, 48.9], [3.7, 62, 38.5], [3.7, 68.3, 38.5], [3.7, 68.3, 48.9]); k.quad('stone', [-2.9, 62, 38.5], [-2.9, 62, 48.9], [-2.9, 68.3, 48.9], [-2.9, 68.3, 38.5]);
  // four square corner towers with octagonal copper domes
  for (const [cx, cz, front] of [[-13.4, 48, 1], [14.2, 48, 1], [-13.4, 5, 0], [14.2, 5, 0]]) {
    const q = rect(cx - 4.1, cz - 5.4, cx + 4.1, cz + 5.4); const tw = (w) => [{ u: w / 2, y: 37.6, w: 1.5, h: 3.8, depth: 0.6, sill: SL, trim: T }, { u: w / 2, y: 43.4, w: 1.7, h: 5, arch: 'round', depth: 0.6, sill: SL, trim: T }, { u: w / 2 - 1.2, y: 51, w: 1.15, h: 6.2, arch: 'round', depth: 0.6, trim: T }, { u: w / 2 + 1.2, y: 51, w: 1.15, h: 6.2, arch: 'round', depth: 0.6, trim: T }, ...row(4, w / 2 - 2.9, w / 2 + 2.9, { y: 60.6, w: 0.85, h: 3.6, arch: 'round', depth: 0.55, seg: 6, fill: 'dark' })];
    k.loop(q, (a, b, i, L) => { const c = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], out = front ? c[1] > cz - 1 && Math.abs(c[0]) > Math.abs(cx) - 4.3 : c[1] < cz + 1; k.wall('stone', a, b, out ? 29 : 60, 68.1, { open: out ? tw(L) : [] }); }); k.cap('copper', q, 68.1);
    for (const [y, h, p] of [[58.2, 0.4, 0.22], [49.4, 0.3, 0.16], [67.5, 0.65, 0.5]]) k.band('trim', q, y, h, p, y > 60 ? 'copper' : 'trim'); k.dentils('trim', q, 66.8, 0.7, 0.38, 0.38, 0.4);
    if (!k.lod) for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { k.cyl('stone', cx + a * 3.9, 57, cz + b * 5.2, 0.7, 0.7, 11.8, 8); k.cyl('copper', cx + a * 3.9, 68.8, cz + b * 5.2, 0.85, 0.02, 2.4, 8); }
    k.at(cx, 0, cz, Math.PI / 8, 1, () => { const oc = ngon(0, 0, 3.9, 8); k.loop(oc, (a, b, i, L) => k.wall('trim', a, b, 68.1, 70.4, { open: [{ u: L / 2, y: 68.6, w: 1.5, h: 1.5, depth: 0.25, fill: 'dark' }] })); k.lathe('copper', 0, 0, [[4.15, 70.3], [4.3, 70.6], [4.1, 71.6], [3.55, 73.2], [2.6, 74.8], [1.3, 76.1], [0.55, 76.6], [0.6, 77.3], [0.25, 78], [0.05, 79.4]], k.lod ? 8 : 18); if (!k.lod) for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); let pr = null; for (const [r, y] of [[4.35, 70.6], [4.18, 71.6], [3.62, 73.2], [2.66, 74.8], [1.35, 76.15]]) { const q = [c * r, y, s * r]; if (pr) k.limb('copper', pr, q, 0.13, 0.13, 5); pr = q; } } });
  }
  // carriage porch: three broad round arches, terrace on top, steps
  const pf = [4, 10.85, 17.7].map((u, i) => ({ u: u + 0, y: 34.9, w: i === 1 ? 5.4 : 4.9, h: 6.6, arch: 'round', depth: 1.5, fill: 'porch', trim: { k: 'trim', w: 0.8, p: 0.25, inner: 0.4 }, seg: 16 }));
  k.wall('stone', [-10.4, 54], [11.3, 54], 29, 43.4, { open: pf }); for (const s of [[[11.3, 54], [11.3, 48.9]], [[-10.4, 48.9], [-10.4, 54]]]) k.wall('stone', s[0], s[1], 29, 43.4, { open: [{ u: 2.55, y: 35.4, w: 3, h: 5.4, arch: 'round', depth: 0.8, trim: T, fill: 'porch' }] }); const PP = rect(-10.4, 48.9, 11.3, 54); k.cap('trim', PP, 43.4); k.band('trim', PP, 42.7, 0.7, 0.4); k.dentils('trim', PP, 42.1, 0.6, 0.4, 0.3, 0.4); k.crenel('trim', PP, 43.4, { h: 1.1, sill: 0.8, w: 0.5, gap: 1.2, t: 0.35, skip: [] });
  if (!k.lod) { for (const u of [-9.4, -3.05, 3.95, 10.3]) for (const d of [-0.55, 0.55]) k.column('trim', u + d, 34.9, 54.35, 0.24, 4.4, { order: 'cushion', seg: 8 }); for (const e of [-6.4, 0.45, 7.3]) { k.box('door', e, 34.9, 52.65, 2.6, 3.4, 0.12); k.box('trim', e, 34.9, 52.72, 0.1, 3.4, 0.1); k.light(e, 39.5, 53.3, 11, 0xffc27a, 1); } }
  k.steps('trim', 0.45, G + 0.1, 59.2, 19, 11, 0.165, 0.45); for (const e of [-9.8, 10.7]) { k.box('trim', e, 30, 56.6, 1.4, 5.6, 5.2); k.lampPost('iron', 'lamp', e, 35.6, 58, 3.2, 0.3); }
}
function flank(k, m) { // m = -1 west, 1 east
  const c = 0.4, E = (e) => c + m * e, bx = (e0, s0, e1, s1) => rect(Math.min(E(e0), E(e1)), s0, Math.max(E(e0), E(e1)), s1), wl = (p, q, ...r) => m > 0 ? range(k, [E(p[0]), p[1]], [E(q[0]), q[1]], ...r) : range(k, [E(q[0]), q[1]], [E(p[0]), p[1]], ...r);
  const S = 28.6; // connecting range
  wl([17.7, S], [44.6, S], 5); wl([44.6, 3.4], [17.7, 3.4], 5); courses(k, bx(17.7, 3.4, 44.6, S)); const r = bx(17.7, 3.4, 47, S);
  k.roof('slate', r[0][0], 3.4, r[1][0], S, 53.1, 9.6, { axis: 'x', eave: 0.5 });
  if (m < 0) for (let i = 0; i < 4; i++) k.dormer('stone', 'slate', E(20.6 + i * 6.1), 53.2, S - 0.2, 3.6, 4, 8, 0, { ww: 2.1, wh: 3.2, g: 3.2, arch: 'round', sill: 0.6 }); else { k.pyramid('slate', bx(18.4, 4, 44, S - 0.6), 53.4, [E(32.6), 67, 16]); if (!k.lod) k.cyl('copper', E(32.6), 66.6, 16, 0.3, 0.03, 2.4, 6); }
  // end block running north-south
  wl([62, 20], [62, 14.5 + 6], 0); wl([62, 2.8], [62, -13.5], 3); wl([41.2, -13], [41.2, 3.4], 3); const B = bx(41.2, -33, 62, 29); courses(k, bx(41.2, -30, 62, 20)); k.roof('slate', B[0][0], -32.8, B[1][0], 21, 53.1, 9.6, { axis: 'z', eave: 0.4, gk: 'stone' }); k.prism('stone', bx(50, 18.8, 61.3, 21), 29, 53.1);
  // south pavilion: steep hipped roof, big gable, corner turrets
  const p0 = 44.4, p1 = 61, s0 = 20, s1 = 43, q = bx(p0, s0, p1, s1); const front = [{ u: 8.3, y: 43.2, w: 7, h: 9.4, arch: 'round', depth: 1, trim: { k: 'trim', w: 0.75, p: 0.28, inner: 0.3 }, sill: SL, mull: { k: 'trim', n: 4, w: 0.24, tr: [4, 6.2] } }, ...row(3, 4.4, 12.2, { y: 37.6, w: 1.7, h: 4, depth: 0.6, sill: SL, trim: T }), ...row(3, 4.4, 12.2, { y: 34.5, w: 1.4, h: 1.7, depth: 0.5, arch: 'seg', seg: 4 }), ...row(5, 4.2, 12.4, { y: 54.4, w: 1.05, h: 3.6, arch: 'round', depth: 0.5, seg: 6 }), ...[2, 14.6].flatMap(u => [{ u, y: 44, w: 1, h: 5, arch: 'round', depth: 0.5, trim: T, seg: 6 }, { u, y: 37.6, w: 1, h: 3.6, depth: 0.5 }])];
  k.wall('stone', [q[0][0], s1], [q[1][0], s1], 29, 59.9, { open: front }); const sd = (L) => bays(L, 4, { m: 1.6 }).concat(row(8, 1.8, L - 1.8, { y: 55, w: 1.0, h: 3, arch: 'round', depth: 0.45, seg: 6 }));
  k.wall('stone', [q[1][0], s1], [q[1][0], s0], 29, 59.9, { open: sd(23) }); k.wall('stone', [q[0][0], s0], [q[0][0], s1], 29, 59.9, { open: sd(23) }); k.wall('stone', [q[1][0], s0], [q[0][0], s0], 50, 59.9);
  for (const [y, h, p] of [[36.9, 0.35, 0.22], [42.5, 0.3, 0.16], [53.4, 0.35, 0.2]]) k.band('trim', q, y, h, p, 'slate'); k.dentils('trim', q, 58.7, 0.65, 0.4, 0.34, 0.62); k.band('trim', q, 59.35, 0.55, 0.5, 'slate');
  k.prism('slate', q, 59.9, 73.6, { topPoly: rect(E(52.7) - 0.4, 27.4, E(52.7) + 0.4, 35.8), cap: 'copper' });
  gable(k, [E(52.7) - 4.4, s1 + 0.1], [E(52.7) + 4.4, s1 + 0.1], 60, 68, row(3, 1.7, 7.1, { y: 61, w: 1.2, h: 3.4, arch: 'round', depth: 0.5, trim: T, seg: 6 }), { y0: 59 }); k.roof('slate', E(52.7) - 4.4, 32, E(52.7) + 4.4, s1 - 0.1, 60, 8, { axis: 'z', eave: 0.2 });
  for (const [e, s] of [[p0, s1], [p1, s1]]) { k.cyl('stone', E(e), 29, s, 1.25, 1.25, 33.5, k.lod ? 6 : 14); k.cyl('trim', E(e), 60.4, s, 1.5, 1.5, 0.6, k.lod ? 6 : 14); k.cyl('copper', E(e), 62.5, s, 1.55, 0.03, 5.6, k.lod ? 6 : 14); }
  // side gable (toward the avenue) and the rear cross wing
  const sg = (s0, s1, e, pk) => { const a = m > 0 ? [E(e), s1] : [E(e), s0], b = m > 0 ? [E(e), s0] : [E(e), s1], L = s1 - s0; gable(k, a, b, 53.1, pk, [...bays(L, 3, { m: 1.4 }).filter(o => o.y < 49), ...row(3, L / 2 - 3.2, L / 2 + 3.2, { y: 50.2, w: 1.35, h: 5.4, arch: 'round', depth: 0.6, trim: T })]); const r = bx(e - 24, s0, e, s1); k.roof('slate', m > 0 ? E(e - 12) : r[0][0], s0, m > 0 ? r[1][0] : E(e - 12), s1, 53.1, pk - 53.1 - 0.4, { axis: 'x', eave: 0.35 }); wl([e, s0], [e - 3, s0], 0); wl([e - 3, s1], [e, s1], 0); };
  sg(3, 19.6, 64.4, 61.9); sg(-32.8, -13.2, 64.2, 63.9); wl([64.2, -32.8], [41.2, -32.8], 4); wl([41.2, -32.8], [41.2, -13], 3);
  for (const [e, s] of [[56.5, 10], [48, 10], [56.5, -8], [48, -16]]) chimney(k, E(e), s, 56, 66.4);
}
function north(k) { // legislative library wing
  const P = rect(-17.6, -66, 18.4, -22); range(k, [18.4, -22], [18.4, -66], 7, 57.4); range(k, [-17.6, -66], [-17.6, -22], 7, 57.4); range(k, [18.4, -66], [-17.6, -66], 5, 57.4); range(k, [-17.6, -22], [18.4, -22], 0, 57.4); courses(k, P, 57.4); k.prism('slate', P, 57.4, 62.5, { topScale: 0.6 });
  k.prism('stone', rect(-3, -22.2, 3.8, 0), 29, 43.7, { cap: 'slate' }); k.prism('stone', rect(-73.4, 9, -61, 20.6), 29, 42.4, { cap: 'slate' });
}
function build(lib, lod) {
  const k = new Kit(lib, { lod, seed: 5 }); k.at(0, 0, 0, ANG, 1, () => { centre(k); flank(k, -1); flank(k, 1); north(k);
    if (!lod) { // two captured Crimean War cannon flanking the approach, paired lamp standards
      for (const s of [-1, 1]) { const e = 0.45 + s * 14, z = 63; k.box('trim', e, 31.6, z, 2.2, 1.9, 3.6); k.limb('iron', [e, 34.6, z - 1.2], [e, 34.95, z + 2.3], 0.33, 0.2, 10); k.box('iron', e, 33.5, z, 1.0, 0.7, 2.4); for (const t of [-0.7, 0.8]) for (const d of [-1, 1]) k.beam('iron', [e + d * 0.55, 33.9, z + t], [e + d * 0.75, 33.9, z + t], 0.8, 0.8, 12); }
      for (const z of [66, 80]) for (const e of [-7, 8]) k.lampPost('iron', 'lamp', e, 32.9 + (z < 70 ? 0.2 : -0.3), z, 4.2, 0.3, 16); } });
  const up = { color: 0xffbe85, k: 0.7, y: 33.5, h: 13, step: 5.4 };
  return k.done({ stone: stone(lib, { pbr: 'sandstone', scale: 3, color: 0xa27a69, course: [0.38, 0.95, 0.025, 0.3], bump: 1.5, up }), trim: stone(lib, { pbr: 'sandstone', scale: 3, color: 0x906456, up }), slate: stone(lib, { pbr: 'roof_shingles', scale: 2, color: 0x4b4847, rough: 0.7, course: [0.3, 0.35, 0.02, 0.35] }), copper: stone(lib, { pbr: 'roof_copper', scale: 3, color: 0x6fa08c, up: { color: 0xd8ffe8, k: 0.35, y: 66, h: 14 } }),
    glass: glass(lib, { pane: [0.75, 1.1, 0.06], bar: 0x3b2c26, lit: 0.4 }), dark: lib.mat({ color: 0x2a1c18, roughness: 0.9 }), porch: lib.mat({ color: 0x33211b, roughness: 0.85, emissive: 0x2a1608 }), door: stone(lib, { pbr: 'wood_dark', scale: 2, color: 0x4a2d1c }), iron: lib.mat({ color: 0x23272a, metalness: 0.7, roughness: 0.5 }), lamp: lamp(lib), flag: lib.mat({ color: 0xb3202a, roughness: 0.8, side: 2 }) }, [X, Z], 'queens-park');
}
// ---- monuments: [x, z, ground, kind, facing (0 = south), pedestal height, figure height]
const MON = [[-370, -2178, 34.6, 'coat', 0.32, 2.2, 2.6], [-349, -2163, 33.9, 'queen', 0.32, 3, 2.6], [-370, -2127, 33.1, 'coat', 0.32, 2.6, 2.8], [-399, -2117, 33.1, 'point', 0.32, 2.6, 2.8], [-442, -2125, 33.1, 'coat', 0.32, 2.4, 2.8], [-335, -2048, 29.6, 'coat', 0.32, 2.4, 2.9], [-348, -2012, 28.9, 'coat', 0.32, 3.4, 3], [-550, -2223, 34.6, 'flag', -1.25, 7.5, 2.6]];
function monuments(lib, lod) {
  const k = new Kit(lib, { lod }), P = (x, z, y, w, h, d, a) => k.at(x, y, z, a, 1, () => { k.box('granite', 0, -2, 0, w * 1.7, 2.4, d * 1.7); k.box('granite', 0, 0.4, 0, w * 1.35, 0.35, d * 1.35); k.prism('granite', rect(-w / 2, -d / 2, w / 2, d / 2), 0.75, h - 0.3, { topScale: 0.9 }); k.box('granite', 0, h - 0.3, 0, w * 1.1, 0.3, d * 1.1); if (!lod) k.box('bronze', 0, h * 0.45, d * 0.47, w * 0.5, 0.5, 0.05); });
  for (const [x, z, g, kind, a, ph, fh] of MON) { const lx = x + 482, lz = z + 2424; P(lx, lz, g, 1.5, ph, 1.5, a); if (kind === 'queen') { k.at(lx, g + ph, lz, a, 1.45, () => { k.box('bronze', 0, 0, -0.15, 0.9, 0.55, 0.8); k.box('bronze', 0, 0.5, -0.5, 0.9, 1.2, 0.12); k.lathe('bronze', 0, 0.1, [[0.5, 0], [0.42, 0.5], [0.24, 0.75], [0.26, 1.05], [0.08, 1.2]], 10); k.ball('bronze', 0, 1.34, 0.1, 0.1, 0.13, 0.11); }); } else k.figure('bronze', lx, g + ph, lz, fh, a, kind); }
  P(0, 0, 35.5, 2.2, 4, 4.6, 0.32); k.equestrian('bronze', 0, 39.5, 0, 4.7, 0.32); k.cyl('granite', 0, 34.9, 0, 9, 9, 0.75, lod ? 8 : 40); if (!lod) for (const [x, z] of [[7, 5], [-7, 5], [7, -6], [-7, -6]]) k.lampPost('iron', 'lamp', x, 35.5, z, 4, 0.26);
  return k.done({ granite: stone(lib, { pbr: 'limestone', scale: 3, color: 0x8d857c, up: { k: 0.5, y: 33, h: 6 } }), bronze: stone(lib, { color: 0x4a5a4c, rough: 0.55, metal: 0.45, up: { k: 0.6, y: 35, h: 8 } }), iron: lib.mat({ color: 0x23272a, metalness: 0.7, roughness: 0.5 }), lamp: lamp(lib) }, [-482, -2424], 'qp-monuments');
}
export default [{
  id: 'queens-park', name: 'Ontario Legislative Building', x: X, z: Z, y: 0, near: 900,
  footprint: W([[-74, 24], [-74, 8], [-66, -34], [-19, -34], [-19, -69], [20, -69], [20, -34], [66, -34], [66, 20], [63, 45], [20, 45], [20, 60], [-19, 60], [-19, 45], [-62, 45], [-64, 24]]),
  info: { built: '1886-1893', architect: 'Richard A. Waite', height: 56, text: 'Seat of the Legislative Assembly of Ontario, a Richardsonian Romanesque pile in pink Credit Valley sandstone. Members first met here on 4 April 1893.' },
  solids: [rect(-17.4, 0, 18.2, 49), rect(-10.4, 49, 11.3, 54), rect(-44, 3.4, 45, 28.6), rect(-61.6, -33, -40.8, 43), rect(41.6, -33, 62.4, 43), rect(-64, 3, -61, 19.6), rect(61, 3, 64.8, 19.6), rect(-17.6, -66, 18.4, 0)].map(p => ({ poly: W(p), y0: 28, y1: 60 })),
  build: (lib) => build(lib, 0), buildFar: (lib) => build(lib, 1),
}, {
  id: 'edward-vii', name: "Queen's Park monuments", x: -482, z: -2424, y: 0, near: 450, far: 1500, hide: { tree: [ngon(-482, -2424, 10, 12), ...MON.map(m => ngon(m[0], m[1], 4, 8))] },
  info: { built: '1922 (moved here 1969)', architect: 'Thomas Brock', height: 9, text: 'The bronze equestrian King Edward VII came from Delhi, where it stood in Edward Park, and was re-erected in Queen\'s Park in 1969.' },
  solids: [{ poly: ngon(-482, -2424, 3, 8), y0: 30, y1: 44 }, ...MON.map(m => ({ poly: ngon(m[0], m[1], 1.3, 6), y0: 25, y1: m[2] + m[5] + 2 }))],
  build: (lib) => monuments(lib, 0), buildFar: (lib) => monuments(lib, 1),
}];
