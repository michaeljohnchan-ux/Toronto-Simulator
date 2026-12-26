// Superstructures of the bridges people know by name, generated along the measured path of each bridge.
import { K } from './consts.js';
const STEEL_G = [.27, .33, .29, .08], CONC = [.80, .79, .76], CONC_D = [.62, .61, .58], WHITE = [.80, .81, .80, .04], STAIN = [.46, .47, .48, .35], YEL = [.86, .60, .02, .03], RED = [.42, .035, .03, .04], DARK = [.07, .075, .075, .1], ROD = [.42, .44, .46, .3];
export function special(G, p, lights) {
  const X0 = p.meta.ox, Z0 = p.meta.oz, s = path(p, X0, Z0), L = s.L, k = p.meta.kind;
  if (k === K.BLOOR) bloor(G, s, lights); else if (k === K.LEASIDE) leaside(G, s); else if (k === K.QUEEN) queen(G, s); else if (k === K.BROCK) truss(G, s, 6.2, DARK, Math.min(60, L * .4));
  else if (k === K.HUMBER) arch(G, s, { a: .06 * L, b: .94 * L, rise: 21.3, col: WHITE, lean: -.17, tube: 1.2, drop: 1 }); else if (k === K.LUZ) arch(G, s, { a: 0.02 * L, b: .98 * L, rise: 10, col: YEL, lean: .12, tube: .55, drop: 1 });
  else if (k === K.GARRISON) arch(G, s, { a: 0.02 * L, b: .98 * L, rise: Math.min(10, L * .16), col: STAIN, lean: .18, tube: .6, drop: 1, single: true });
  else if (k === K.CHERRY) { arch(G, s, { a: .04 * L, b: .96 * L, rise: L * .17, col: WHITE, lean: -.05, tube: 1.1, drop: 1, inner: RED }); }
  else if (k === K.CHERRY_S || k === K.COMM) arch(G, s, { a: .04 * L, b: .96 * L, rise: L * .16, col: WHITE, lean: -.05, tube: 1.3, drop: 1, inner: RED });
  else if (k === K.GLEN) archUnder(G, s, [[.12, .88]], [.33, .36, .33, .06], 2);
}
function path(p, X0, Z0) {
  const n = p.x.length, d = new Float64Array(n); for (let i = 1; i < n; i++) d[i] = d[i - 1] + Math.hypot(p.x[i] - p.x[i - 1], p.z[i] - p.z[i - 1]);
  const at = (u) => { u = Math.max(0, Math.min(d[n - 1], u)); let i = 1; while (i < n - 1 && d[i] < u) i++; const f = (u - d[i - 1]) / Math.max(1e-6, d[i] - d[i - 1]), m = (a) => a[i - 1] + (a[i] - a[i - 1]) * f, a = Math.max(0, i - 2), b = Math.min(n - 1, i + 1); let tx = p.x[b] - p.x[a], tz = p.z[b] - p.z[a]; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l; return { x: m(p.x) - X0, z: m(p.z) - Z0, y: m(p.y), w: m(p.w), g: m(p.g), tx, tz }; };
  return { L: d[n - 1], at, P: (u, o, y) => { const q = at(u); return [q.x - q.tz * o, y, q.z + q.tx * o]; } };
}
/** arch ribs above the deck with hangers; lean > 0 = outwards */
function arch(G, s, o) {
  const N = 28, g = G.plain; for (const sd of o.single ? [1] : [-1, 1]) { let prev = null; for (let i = 0; i <= N; i++) { const f = i / N, u = o.a + (o.b - o.a) * f, q = s.at(u), h = 4 * o.rise * f * (1 - f) - o.drop, c = s.P(u, sd * (q.w + .35 + o.lean * Math.max(0, h)), q.y + h); if (prev) g.beam(prev, c, o.tube * .8, o.tube, o.col); prev = c; if (i % 2 === 0 && h > 1.5) g.beam(c, s.P(u, sd * (q.w - .05), q.y - .2), .07, .07, o.inner && i % 4 === 0 ? o.inner : ROD); } }
  if (!o.single && o.rise > 11) for (const f of [.3, .4, .5, .6, .7]) { const u = o.a + (o.b - o.a) * f, q = s.at(u), h = 4 * o.rise * f * (1 - f) - o.drop, w = q.w + .35 + o.lean * h; g.beam(s.P(u, -w, q.y + h), s.P(u, w, q.y + h), .5, .5, o.col); }
  for (const u of [0, s.L]) { const q = s.at(u); G.conc.box(q.x, Math.min(q.g, q.y - 4) - 1, q.z, q.tx, q.tz, 1.2, q.w + 1.2, q.y - .5 - Math.min(q.g, q.y - 4) + 1, CONC); }
  if (o.inner) for (let u = 0; u < s.L; u += 6) { const q = s.at(u); for (const sd of [-1, 1]) g.beam(s.P(u, sd * (q.w + .05), q.y - .9), s.P(Math.min(s.L, u + 6), sd * (q.w + .05), s.at(u + 6).y - .9), .3, .8, o.col); }
}
/** through truss (Bathurst Street's Sir Isaac Brock Bridge) over the first `len` metres */
function truss(G, s, H, col, len) {
  const n = Math.round(len / 6), g = G.plain, y = (u) => s.at(u).y; for (const sd of [-1, 1]) for (let i = 0; i <= n; i++) { const u = i * len / n, v = (i + 1) * len / n, w = s.at(u).w - 2.4, a = s.P(u, sd * w, y(u)), t = s.P(u, sd * w, y(u) + H); if (i > 0 && i < n) g.beam(a, t, .35, .35, col); if (i < n) { const b = s.P(v, sd * w, y(v)), c = s.P(v, sd * w, y(v) + H); if (i > 0 && i < n - 1) g.beam(t, c, .5, .55, col); g.beam(a, b, .5, .7, col); if (i === 0) g.beam(a, c, .5, .5, col); else if (i === n - 1) g.beam(t, b, .5, .5, col); else i & 1 ? g.beam(a, c, .3, .3, col) : g.beam(t, b, .3, .3, col); } }
  for (let i = 1; i < n; i++) { const u = i * len / n, w = s.at(u).w - 2.4; g.beam(s.P(u, -w, y(u) + H), s.P(u, w, y(u) + H), .3, .5, col); if (i < n - 1) { const v = (i + 1) * len / n; g.beam(s.P(u, -w, y(u) + H), s.P(v, w, y(v) + H), .16, .16, col); g.beam(s.P(u, w, y(u) + H), s.P(v, -w, y(v) + H), .16, .16, col); } }
}
/** spandrel-braced steel arches under the deck; spans as fractions of the length, tapered concrete piers between */
function archUnder(G, s, spans, col, ribs, opt = {}) {
  const g = G.plain, dk = opt.deck ?? 1.0;
  for (const [f0, f1] of spans) { const a = f0 * s.L, b = f1 * s.L, S = b - a, qa = s.at(a), qb = s.at(b), qm = s.at((a + b) / 2), N = Math.max(8, 2 * Math.round(S / 11)), w = qm.w - 1.4, rise = opt.rise ? S * opt.rise : S * .24, ys = Math.max(qm.y - dk - 1.2 - rise, Math.max(qa.g, qb.g) + 1.5), R = qm.y - dk - 1.1 - ys;
    for (let r = 0; r < ribs; r++) { const o = ribs === 1 ? 0 : -w + 2 * w * r / (ribs - 1), P = []; for (let i = 0; i <= N; i++) { const f = i / N, u = a + S * f; P.push([s.P(u, o, ys + R * 4 * f * (1 - f)), s.P(u, o, s.at(u).y - dk)]); }
      for (let i = 0; i <= N; i++) { if (i < N) { g.beam(P[i][0], P[i + 1][0], .55, 1.15, col); g.beam(P[i][1], P[i + 1][1], .45, .9, col); const m = i < N / 2 ? [P[i][1], P[i + 1][0]] : [P[i][0], P[i + 1][1]]; if (Math.abs(i + .5 - N / 2) > 1) g.beam(m[0], m[1], .26, .3, col); } if (P[i][1][1] - P[i][0][1] > 1) g.beam(P[i][0], P[i][1], .34, .4, col); }
      if (r) for (let i = 0; i <= N; i += 1) { const f = i / N, u = a + S * f, o2 = -w + 2 * w * (r - 1) / (ribs - 1), y = ys + R * 4 * f * (1 - f); g.beam(s.P(u, o2, y), s.P(u, o, y), .2, .26, col); if (i < N) { const v = a + S * (i + 1) / N, yy = ys + R * 4 * (i + 1) / N * (1 - (i + 1) / N); g.beam(s.P(u, o2, y), s.P(v, o, yy), .14, .14, col); } } } }
  return s;
}
function pier(G, s, u, half, extra, top) { const q = s.at(u), y0 = q.g - 2, y1 = top ?? q.y - .6, H = y1 - y0, n = 5; for (let i = 0; i < n; i++) { const f = i / n, k = 1 + .28 * (1 - f); G.conc.box(q.x, y0 + H * f, q.z, q.tx, q.tz, half * k, (q.w + extra) * (1 + .06 * (1 - f)), H / n + .02, CONC); } G.conc.box(q.x, y1 - 1.1, q.z, q.tx, q.tz, half * 1.18, q.w + extra + .5, 1.1, [.88, .87, .84]); for (const sd of [-1, 1]) { const c = s.P(u, sd * (q.w + extra + .1), 0); G.conc.box(c[0], y0, c[2], q.tx, q.tz, half * .62, .6, H + 1.6, CONC_D); } }
/** Prince Edward Viaduct, Don section: five spandrel-braced arches 48 / 73 / 86 / 73 / 48 m, subway on the lower deck, and the Luminous Veil (2003) */
function bloor(G, s, lights) {
  const L = s.L, tot = 48.2 + 73.2 + 85.8 + 73.2 + 48.2 + 4 * 6, k = Math.min(1, L * .94 / tot), sp = [48.2, 73.2, 85.8, 73.2, 48.2].map(v => v * k), big = L > 250; let u = (L - tot * k) / 2; const spans = [], piers = [];
  if (big) for (let i = 0; i < 5; i++) { spans.push([u / L, (u + sp[i]) / L]); u += sp[i]; if (i < 4) { piers.push(u + 3 * k); u += 6 * k; } } else spans.push([.12, .88]);
  archUnder(G, s, spans, STEEL_G, 4, { deck: 6.4, rise: .23 }); for (const p of piers) pier(G, s, p, 2.7, .4); if (big) for (const p of [spans[0][0] * L - 3, spans.at(-1)[1] * L + 3]) pier(G, s, p, 3.2, .4);
  // lower deck: open steel framing between road and subway level
  const g = G.plain, N = Math.round(L / 7); for (let i = 0; i < N; i++) { const a = i * L / N, b = (i + 1) * L / N, q = s.at(a), r = s.at(b); if (q.y - q.g < 7.5) continue; for (const sd of [-1, 1]) { const w = q.w - 1.2; g.beam(s.P(a, sd * w, q.y - .9), s.P(a, sd * w, q.y - 6.4), .4, .4, STEEL_G); g.beam(s.P(a, sd * w, q.y - 1.3), s.P(b, sd * w, r.y - 1.3), .4, 1, STEEL_G); g.beam(s.P(a, sd * w, q.y - (i & 1 ? 1 : 6)), s.P(b, sd * w, r.y - (i & 1 ? 6 : 1)), .22, .26, STEEL_G); } g.beam(s.P(a, -q.w + 1, q.y - 6.2), s.P(a, q.w - 1, q.y - 6.2), .4, .8, STEEL_G); G.conc.q(s.P(b, -5, r.y - 5.7), s.P(a, -5, q.y - 5.7), s.P(a, 5, q.y - 5.7), s.P(b, 5, r.y - 5.7), CONC_D); g.beam(s.P(a, -q.w + 1, q.y - 1.1), s.P(a, q.w - 1, q.y - 1.1), .35, .8, STEEL_G); }
  // Luminous Veil: raking masts every 9.6 m, 5 m rods every 0.16 m (drawn as thin quads, every second rod)
  const M = Math.round(L / 9.6); for (const sd of [-1, 1]) { for (let i = 0; i <= M; i++) { const v = i * L / M, q = s.at(v), a = s.P(v, sd * (q.w + .1), q.y - .6), b = s.P(v, sd * (q.w + 1.35), q.y + 5.4); g.beam(a, b, .22, .3, STAIN); g.beam(s.P(v, sd * (q.w + .1), q.y + .2), s.P(v, sd * (q.w + .5), q.y + 5.1), .1, .1, STAIN); if (i < M) { const w2 = (i + 1) * L / M, r = s.at(w2); for (const h of [.35, 5.15]) g.beam(s.P(v, sd * (q.w + .5), q.y + h), s.P(w2, sd * (r.w + .5), r.y + h), .1, .1, STAIN); } if (i % 3 === 0) lights.push(...s.P(v, sd * (q.w + .6), q.y + 5.2), 20, 34, 48, 12, 0); }
    for (let v = 0; v < L; v += .34) { const q = s.at(v), a = s.P(v, sd * (q.w + .5), q.y + .35), t = .014; g.q([a[0] - q.tx * t, a[1], a[2] - q.tz * t], [a[0] + q.tx * t, a[1], a[2] + q.tz * t], [a[0] + q.tx * t, a[1] + 4.8, a[2] + q.tz * t], [a[0] - q.tx * t, a[1] + 4.8, a[2] - q.tz * t], ROD); } }
}
/** Leaside (Millwood) Bridge: deck truss on tall concrete-capped steel towers */
function leaside(G, s) { const g = G.plain, col = [.30, .36, .32, .08], N = Math.round(s.L / 7.5), H = 7; for (const f of [-1, -.33, .33, 1]) for (let i = 0; i < N; i++) { const a = i * s.L / N, b = (i + 1) * s.L / N, q = s.at(a), r = s.at(b), w = (q.w - 1.6) * f; if (Math.min(q.y - q.g, r.y - r.g) < H + 3) continue; const y = (z, d) => z.y - d; g.beam(s.P(a, w, y(q, 1.3)), s.P(b, w, y(r, 1.3)), .45, .8, col); g.beam(s.P(a, w, y(q, H + 1)), s.P(b, w, y(r, H + 1)), .45, .7, col); g.beam(s.P(a, w, y(q, 1.3)), s.P(a, w, y(q, H + 1)), .28, .3, col); g.beam(s.P(a, w, y(q, i & 1 ? H + 1 : 1.3)), s.P(b, w, y(r, i & 1 ? 1.3 : H + 1)), .3, .34, col); if (f > -1 && f < .5) g.beam(s.P(a, -w * 3, y(q, H + 1)), s.P(a, w * 3, y(q, H + 1)), .25, .35, col); }
  for (let u = 26; u < s.L - 20; u += 52) { const q = s.at(u); if (q.y - q.g > H + 4) pier(G, s, u, 1.7, -1.2, q.y - H - 1.4); } }
/** Queen Street Viaduct: Pratt through truss and the clock with "This river I step in is not the river I stand in" */
function queen(G, s) { const a = s.L * .28, b = s.L * .72, n = 8, H = 7.5, g = G.plain, c = [.13, .19, .15, .06], w = (u) => s.at(u).w - 2.6, y = (u) => s.at(u).y; for (const sd of [-1, 1]) for (let i = 0; i < n; i++) { const u = a + (b - a) * i / n, v = a + (b - a) * (i + 1) / n, h0 = i ? H : 0, h1 = i < n - 1 ? H : 0; g.beam(s.P(u, sd * w(u), y(u) + h0), s.P(v, sd * w(v), y(v) + h1), .5, .55, c); g.beam(s.P(u, sd * w(u), y(u)), s.P(v, sd * w(v), y(v)), .5, .8, c); if (i) g.beam(s.P(u, sd * w(u), y(u)), s.P(u, sd * w(u), y(u) + H), .34, .34, c); if (i && i < n - 1) i < n / 2 ? g.beam(s.P(u, sd * w(u), y(u) + H), s.P(v, sd * w(v), y(v)), .26, .26, c) : g.beam(s.P(u, sd * w(u), y(u)), s.P(v, sd * w(v), y(v) + H), .26, .26, c); }
  for (let i = 1; i < n; i++) { const u = a + (b - a) * i / n; g.beam(s.P(u, -w(u), y(u) + H), s.P(u, w(u), y(u) + H), .3, .55, c); } }
