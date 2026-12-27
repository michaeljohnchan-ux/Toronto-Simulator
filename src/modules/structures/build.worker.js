// Tile pack -> merged geometry. Materials: conc (concrete), road (asphalt), ball (ballast + ties), plain (painted metal, steel, paint, wood).
import earcut from 'earcut';
import { K, THICK, XQ, YQ, SHARED, FREE, FILL, GIRDERS, strips } from './consts.js';
import { Geo } from './geo.js';
import { special } from './special.js';
import { railside } from './railside.js';
import { chunk } from '../../core/chunk.js';
const CONC = [.80, .79, .76], CONC_D = [.60, .59, .56], CONC_L = [.92, .91, .88], WALK = [.95, .94, .91], ASPH = [1, 1, 1], WHITE = [.80, .80, .78], YELL = [.74, .50, .07], GALV = [.45, .47, .48, .25], RUST = [.11, .055, .032, .1], HEAD = [.50, .50, .50, .5], BLACK = [.035, .035, .038, .1];
const GIRD = { [K.GARDINER]: [.235, .262, .245, .06], [K.RAIL]: [.075, .068, .062, .08], [K.TRACK]: [.085, .075, .066, .08], [K.SUBWAY]: [.2, .2, .2, .08], [K.QUEEN]: [.12, .17, .13, .06] };
const lampOf = (k) => k === K.GARDINER || k === K.MOTORWAY ? 45 : k === K.ROAD || k === K.QUEEN || k === K.BLOOR || k === K.LEASIDE ? 34 : 0;

function strip(G, s, full, lights, solids) {
  const { conc, road, ball, plain } = G, k = s.kind, track = s.base === K.TRACK || s.base === K.SUBWAY, tram = k === K.TRAM || k === K.EMBED, foot = k === K.FOOT || s.base === K.FOOT || k === K.SKYWALK, n = s.n;
  const th = THICK[k] ?? 1, P = (j, o, y) => [s.x[j] - s.tz[j] * o, y, s.z[j] + s.tx[j] * o];                           // o: offset to the right of travel
  const UP = full ? 0 : .12, yAt = (j, o) => UP + (o < 0 ? s.y[j] + (s.yl[j] - s.y[j]) * Math.min(1, -o / Math.max(.1, s.l[j])) : s.y[j] + (s.yr[j] - s.y[j]) * Math.min(1, o / Math.max(.1, s.r[j])));
  const band = (g, j, o0a, o1a, o0b, o1b, dy, col, uv) => { const a = P(j, o0a, yAt(j, o0a) + dy), b = P(j, o1a, yAt(j, o1a) + dy), c = P(j + 1, o1b, yAt(j + 1, o1b) + dy), d = P(j + 1, o0b, yAt(j + 1, o0b) + dy); g.q(a, b, c, d, col, uv); };
  const upright = (g, j, oa, ob, ya0, ya1, yb0, yb1, out, col) => { const a = P(j, oa, ya0), b = P(j + 1, ob, yb0), c = P(j + 1, ob, yb1), d = P(j, oa, ya1), L = s.d[j] + s.d0, M = s.d[j + 1] + s.d0; out > 0 ? g.q(b, a, d, c, col, [M, yb0, L, ya0, L, ya1, M, yb1]) : g.q(a, b, c, d, col, [L, ya0, M, yb0, M, yb1, L, ya1]); };
  if (k === K.EMBED || tram) rails(1.495, .02);
  if (k === K.EMBED) return;
  Geo.tag = 'deck'; const rw = foot ? 99 : s.mway ? 99 : s.w / 2;                          // half carriageway; the rest of the deck is a raised walk
  const gap = track ? 2.2 : k === K.GARDINER ? 2.7 : 3.2; let wm = 0; for (let j = 0; j < n; j++) wm += (s.l[j] + s.r[j]) / n; const ng = Math.max(1, Math.round(wm / (full ? gap : 7)));   // same girders along the whole strip
  for (let j = 0; j < n - 1; j++) {
    if (s.sk[j]) continue; const e = s.e[j] || s.e[j + 1], clM = Math.max(s.y[j] - s.g[j], s.y[j + 1] - s.g[j + 1]), l0 = s.l[j], l1 = s.l[j + 1], r0 = s.r[j], r1 = s.r[j + 1], v0 = s.d[j] + s.d0, v1 = s.d[j + 1] + s.d0;
    if (track) {
      Geo.tag = 'ballast'; const y = full ? .16 : .5; /* the distant ground mesh is coarse: stand clear of it */ band(ball, j, -l0, 0, -l1, 0, y, CONC_L, [-l0, v0, 0, v0, 0, v1, -l1, v1]); band(ball, j, 0, r0, 0, r1, y, CONC_L, [0, v0, r0, v0, r1, v1, 0, v1]);
Geo.tag = 'ballastside'; if (!e || s.m[j] === FILL) for (const sd of [-1, 1]) { if ((sd < 0 ? s.el : s.er)[j] === SHARED) continue; const a = sd < 0 ? l0 : r0, b = sd < 0 ? l1 : r1, A = P(j, sd * a, s.y[j] + y), B = P(j + 1, sd * b, s.y[j + 1] + y), wall = e && clM > 1.2, q0 = wall ? 0 : Math.min(3, Math.max(0, s.y[j] - .4 - s.g[j])), q1 = wall ? 0 : Math.min(3, Math.max(0, s.y[j + 1] - .4 - s.g[j + 1]));
        if (wall) { upright(conc, j, sd * a, sd * b, s.g[j] - .6, s.y[j] + y + .12, s.g[j + 1] - .6, s.y[j + 1] + y + .12, sd, CONC); continue; }
        const C = P(j + 1, sd * (b + 1.1 + q1 * 1.4), s.y[j + 1] - .7 - q1), D = P(j, sd * (a + 1.1 + q0 * 1.4), s.y[j] - .7 - q0); sd > 0 ? ball.q(A, D, C, B, CONC, [9, v0, 10.4, v0, 10.4, v1, 9, v1]) : ball.q(D, A, B, C, CONC, [10.4, v0, 9, v0, 9, v1, 10.4, v1]); }
      if (!e || s.m[j] === FILL) continue;
    } else if (foot) { Geo.tag = 'deck'; band(conc, j, -l0, 0, -l1, 0, 0, k === K.FOOT ? WALK : CONC_L); band(conc, j, 0, r0, 0, r1, 0, k === K.FOOT ? WALK : CONC_L); }
    else {
      Geo.tag = 'deck'; for (const sd of [-1, 1]) {
        const a = sd < 0 ? l0 : r0, b = sd < 0 ? l1 : r1, sh = (sd < 0 ? s.el : s.er)[j] === SHARED, w = sh ? 1e3 : rw, ca = Math.min(a, w), cb = Math.min(b, w), walk = !sh && a - ca > .8 && b - cb > .8;
        const A = walk ? ca : a, B = walk ? cb : b; sd < 0 ? band(road, j, -A, 0, -B, 0, 0, ASPH) : band(road, j, 0, A, 0, B, 0, ASPH);
        if (walk) { sd < 0 ? band(conc, j, -a, -ca, -b, -cb, .16, WALK) : band(conc, j, ca, a, cb, b, .16, WALK); upright(conc, j, sd * ca, sd * cb, yAt(j, sd * ca), yAt(j, sd * ca) + .16, yAt(j + 1, sd * cb), yAt(j + 1, sd * cb) + .16, -sd, WALK); }
      }
    }
    if (!e) continue;
    const low = s.m[j] === FILL, slab = track ? .5 : foot ? th : .32, gd = GIRD[k] || CONC_D, gg = GIRD[k] ? plain : conc;
    // edges
    Geo.tag = 'parapet'; 
    if (!(low && clM < .45)) for (const sd of [-1, 1]) {        // a deck lying on the ground has no edge beams
      const ed = (sd < 0 ? s.el : s.er), et = Math.min(ed[j], 1) & Math.min(ed[j + 1], 1) ? ed[j] : ed[j] === FREE && ed[j + 1] === FREE ? FREE : ed[j] || ed[j + 1] ? 3 : 0; if (!et) { if (low && !track && clM > 1 && (s.m[j - 1] || s.m[j + 1])) { const a = sd < 0 ? l0 : r0, b = sd < 0 ? l1 : r1; upright(conc, j, sd * a, sd * b, s.g[j] - .6, yAt(j, sd * a) - .03, s.g[j + 1] - .6, yAt(j + 1, sd * b) - .03, sd, CONC_D); } continue; }
      const a = sd < 0 ? l0 : r0, b = sd < 0 ? l1 : r1, ya = yAt(j, sd * a), yb = yAt(j + 1, sd * b), grade = ed[j] === 2 || ed[j + 1] === 2;
      if (grade && k !== K.GARDINER && k !== K.MOTORWAY) { if (low) continue; }
      if (foot) { upright(conc, j, sd * a, sd * b, low ? s.g[j] - .5 : ya - th, ya, low ? s.g[j + 1] - .5 : yb - th, yb, sd, CONC); if (full && k !== K.HUMBER && k !== K.SKYWALK) railing(j, sd * (a - .08), sd * (b - .08), 0, 1.15, GALV); else if (k === K.SKYWALK) { upright(plain, j, sd * a, sd * b, ya, ya + 2.9, yb, yb + 2.9, sd, [.10, .14, .16, .3]); if (sd > 0) band(conc, j, -l0, r0, -l1, r1, 2.95, CONC_L); } continue; }
      const walk = !track && !s.mway && a - Math.min(a, rw) > .8, solid = k === K.GARDINER || k === K.MOTORWAY || k === K.ROAD && !walk || track, h = track ? .75 : solid ? .82 : .35, t = .36, bot = low ? -9 : track ? th : slab + .28;
      const y0a = low ? s.g[j] - .6 : ya - bot, y0b = low ? s.g[j + 1] - .6 : yb - bot, fc = track ? GIRD[K.RAIL] : CONC, fg = track ? plain : conc;
      upright(fg, j, sd * a, sd * b, y0a, ya + h, y0b, yb + h, sd, fc);
      upright(fg, j, sd * (a - t), sd * (b - t), ya, ya + h, yb, yb + h, -sd, track ? fc : CONC_L); sd < 0 ? band(fg, j, -a, -a + t, -b, -b + t, h, fc) : band(fg, j, a - t, a, b - t, b, h, fc);
      if (full) { if (k === K.GARDINER || k === K.MOTORWAY) railing(j, sd * (a - .18), sd * (b - .18), h, h + .42, GALV, 2.4, 1); else if (!track && k !== K.BLOOR) railing(j, sd * (a - .18), sd * (b - .18), h, 1.18, GALV, 2.4, 2);
        if (!track && s.d[j + 1] > s.d[j]) solids?.push({ poly: [P(j, sd * a, 0), P(j + 1, sd * b, 0), P(j + 1, sd * (b - .4), 0), P(j, sd * (a - .4), 0)].map(q => [q[0], q[2]]), y0: Math.min(ya, yb) - .5, y1: Math.max(ya, yb) + 1.1 }); }
    }
    if (low) continue;
    // underside: slab soffit, girders
    Geo.tag = 'soffit'; const U = -slab; { const a = P(j, -l0, s.yl[j] + U), b = P(j, r0, s.yr[j] + U), c = P(j + 1, r1, s.yr[j + 1] + U), d = P(j + 1, -l1, s.yl[j + 1] + U); conc.q(b, a, d, c, CONC_D); }
    if (s.m[j] !== GIRDERS) continue;
    Geo.tag = 'girder'; const W0 = l0 + r0, W1 = l1 + r1, bw = gg === plain ? .22 : .28;
    for (let q = 0; q < ng; q++) { const oa = -l0 + W0 * (q + .5) / ng, ob = -l1 + W1 * (q + .5) / ng, ya = yAt(j, oa), yb = yAt(j + 1, ob), fl = full ? .36 : 1.2;
      upright(gg, j, oa + bw / 2, ob + bw / 2, ya - th, ya + U, yb - th, yb + U, 1, gd); upright(gg, j, oa - bw / 2, ob - bw / 2, ya - th, ya + U, yb - th, yb + U, -1, gd);
      gg.q(P(j, oa + fl / 2, ya - th), P(j, oa - fl / 2, ya - th), P(j + 1, ob - fl / 2, yb - th), P(j + 1, ob + fl / 2, yb - th), gd); }
  }
  // abutment faces: where the ground drops away under the deck, and at open ends
  Geo.tag = 'abut'; if (!foot || k === K.FOOT) for (let j = 0; j < n; j++) {
    if (!s.e[j]) continue; const cl = s.y[j] - s.g[j], a = j > 0 ? s.m[j - 1] : -1, b = j < n - 1 ? s.m[j] : -1, open = j === 0 && s.end0 || j === n - 1 && s.end1;
    if (a > 0 && b > 0 && a !== b && !foot) { const q = (o, d) => P(j, o, yAt(j, o) - d), L = -s.l[j], R = s.r[j]; conc.q(q(L, th), q(R, th), q(R, .1), q(L, .1), CONC_D); conc.q(q(R, th), q(L, th), q(L, .1), q(R, .1), CONC_D); continue; }      // girders end on a diaphragm
    if (cl < .3 || !(open || a >= 0 && b >= 0 && (a === FILL) !== (b === FILL))) continue; const g = s.g[j] - .8, L = P(j, -s.l[j], s.yl[j] - .1), R = P(j, s.r[j], s.yr[j] - .1), l = [L[0], g, L[2]], r = [R[0], g, R[2]]; conc.q(l, r, R, L, CONC); conc.q(r, l, L, R, CONC);
  }
  if (track) rails(1.435, .19);
  if (!full) return;
  if (!track && !tram && !foot) marks();
  if (lampOf(k) && lights) lamps();
  function rails(ga, y0) {
    if (!full) return; Geo.tag = 'rail'; const hd = .036, y1 = y0 + (track ? .15 : .012);
    for (let j = 0; j < n - 1; j++) for (const sd of [-1, 1]) { const o = sd * (ga / 2 + hd); if (tram && !s.e[j] && !s.e[j + 1] || tram && s.sk[j]) continue; band(plain, j, o - hd, o + hd, o - hd, o + hd, y1, HEAD); if (track) { upright(plain, j, o + hd, o + hd, s.y[j] + y0 - .05, s.y[j] + y1, s.y[j + 1] + y0 - .05, s.y[j + 1] + y1, 1, RUST); upright(plain, j, o - hd, o - hd, s.y[j] + y0 - .05, s.y[j] + y1, s.y[j + 1] + y0 - .05, s.y[j + 1] + y1, -1, RUST); } }
  }
  function railing(j, oa, ob, y0, y1, col, step = 2.2, bars = 2) {
    const tg = Geo.tag; Geo.tag = 'railing'; const L = s.d[j + 1] - s.d[j], m = Math.max(1, Math.round(L / step)), at = (f, y) => { const a = P(j, oa, yAt(j, oa) + y), b = P(j + 1, ob, yAt(j + 1, ob) + y); return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f]; };
    for (let b = 0; b < bars; b++) { const y = y1 - (y1 - y0) * b / bars; plain.beam(at(0, y), at(1, y), b ? .04 : .075, b ? .04 : .06, col); }
    for (let q = 0; q < m; q++) plain.beam(at((q + .5) / m, y0), at((q + .5) / m, y1), .06, .06, col); Geo.tag = tg;
  }
  function marks() {
    Geo.tag = 'mark'; const lw = s.mway ? 3.65 : 3.4, ln = s.lanes, half = Math.min(ln * lw / 2, s.w / 2 - .2), line = (o, w, c, dash, gap) => {
      for (let j = 0; j < n - 1; j++) { if (s.sk[j] || !s.e[j] && !s.e[j + 1]) continue; const lim = Math.min(o < 0 ? s.l[j] : s.r[j], o < 0 ? s.l[j + 1] : s.r[j + 1]) - .3; if (Math.abs(o) > lim) continue; if (!dash) { band(plain, j, o - w / 2, o + w / 2, o - w / 2, o + w / 2, .018, c); continue; }
        const a = s.d[j] + s.d0, b = s.d[j + 1] + s.d0, L = b - a; for (let u = Math.floor(a / gap) * gap; u < b; u += gap) { const t0 = Math.max(0, (u - a) / L), t1 = Math.min(1, (u + dash - a) / L); if (t1 - t0 < .02) continue; const f = (o, t) => { const A = P(j, o, yAt(j, o) + .018), B = P(j + 1, o, yAt(j + 1, o) + .018); return [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t]; }; plain.q(f(o - w / 2, t0), f(o + w / 2, t0), f(o + w / 2, t1), f(o - w / 2, t1), c); } } };
    if (s.mway || s.link || s.ow) { const f = s.ow < 0 ? -1 : 1; line(-half * f, .13, s.mway || s.link ? YELL : WHITE, 0); line(half * f, .13, WHITE, 0); for (let i = 1; i < ln; i++) line(-half + 2 * half * i / ln, .12, WHITE, 3, s.mway ? 9 : 9); }
    else if (ln >= 2) { line(-.12, .1, YELL, 0); line(.12, .1, YELL, 0); for (let i = 1; i < ln / 2; i++) { line(-half * 2 * i / ln, .1, WHITE, 3, 9); line(half * 2 * i / ln, .1, WHITE, 3, 9); } }
  }
  function lamps() {
    Geo.tag = 'lamp'; const gap = lampOf(k), hi = s.mway || k === K.GARDINER; let q = 0;
    for (let u = Math.ceil(s.d0 / gap) * gap; u < s.d0 + s.d[n - 1]; u += gap, q++) {
      const d = u - s.d0; let j = 0; while (j < n - 2 && s.d[j + 1] < d) j++; const t = (d - s.d[j]) / Math.max(.01, s.d[j + 1] - s.d[j]); if (!s.e[j] || s.sk[j]) continue;
      for (const sd of [-1, 1]) { if ((sd < 0 ? s.el : s.er)[j] !== FREE || (sd < 0 ? s.el : s.er)[j + 1] !== FREE) continue; const o0 = (sd < 0 ? s.l[j] : s.r[j]) - .2, o1 = (sd < 0 ? s.l[j + 1] : s.r[j + 1]) - .2, A = P(j, sd * o0, yAt(j, sd * o0)), B = P(j + 1, sd * o1, yAt(j + 1, sd * o1)), x = A[0] + (B[0] - A[0]) * t, y = A[1] + (B[1] - A[1]) * t, z = A[2] + (B[2] - A[2]) * t, H = hi ? 11 : 8.5, ix = s.tz[j] * sd, iz = -s.tx[j] * sd, R = hi ? 2.6 : 2;
        plain.beam([x, y + .3, z], [x, y + H, z], .19, .19, GALV); plain.beam([x, y + H - .5, z], [x + ix * R, y + H + .1, z + iz * R], .09, .09, GALV); plain.box(x + ix * R, y + H + .02, z + iz * R, ix, iz, .42, .16, .13, GALV); const hx = x + ix * R, hz = z + iz * R, hy = y + H; plain.q([hx - .3, hy, hz - .3], [hx + .3, hy, hz - .3], [hx + .3, hy, hz + .3], [hx - .3, hy, hz + .3], [1, .80, .52, 1]); lights.push(hx, hy - .2, hz, 150, 118, 72, 30, 2); }
    }
  }
}

function bents(G, p, full, solids, lights) {
  if (!p.bn) return; let c = 0;
  for (let i = 0; i < p.bn.length; i++) {
    const x = p.bx[i] / XQ - 128, z = p.bz[i] / XQ - 128, k = p.bk[i], y = p.by[i] / YQ, w = p.bw[i] / 10, a = p.ba[i] / 32767 * Math.PI, tx = Math.cos(a), tz = Math.sin(a), nx = -tz, nz = tx, ys = y - THICK[k] - .02, n = p.bn[i], cols = []; for (let q = 0; q < n; q++, c++) cols.push([p.cv[c] / 50, p.cg[c] / YQ]);
    const rail = k === K.RAIL || k === K.TRACK, gm = Math.min(...cols.map(q => q[1]), ys), H = ys - gm; if (H < .8 || !n) continue; const Hx = p.bh ? ys - p.bh[i] / YQ : H; const D = Math.min(rail ? .8 : k === K.GARDINER ? 1.75 : 1.3, H * .45), t = rail ? .45 : k === K.GARDINER ? .72 : .55, col = rail ? [.075, .068, .062, .08] : CONC, g = rail ? G.plain : G.conc, hw = w / 2 - .25;
    if (Hx < D + 1.4) { if (Hx > .4) { Geo.tag = 'pierwall'; G.conc.box(x, gm - .8, z, tx, tz, t * .8, Math.max(.6, hw - .5), ys - gm + .8, CONC); } continue; }                    // no room for a cap on columns: a solid pier
    // cap beam with haunched cantilevers
    Geo.tag = 'cap'; const o0 = Math.min(...cols.map(q => q[0])) - 1, o1 = Math.max(...cols.map(q => q[0])) + 1, pr = rail ? [[-hw, D], [hw, D]] : [[-hw, D * .5], [Math.max(o0, -hw + .01), D], [Math.min(o1, hw - .01), D], [hw, D * .5]], pt = (o, s, y) => [x + nx * o + tx * s * t, y, z + nz * o + tz * s * t];
    for (let q = 0; q < pr.length - 1; q++) { const [a0, d0] = pr[q], [a1, d1] = pr[q + 1]; if (a1 <= a0) continue; g.q(pt(a1, 1, ys - d1), pt(a0, 1, ys - d0), pt(a0, 1, ys), pt(a1, 1, ys), col); g.q(pt(a0, -1, ys - d0), pt(a1, -1, ys - d1), pt(a1, -1, ys), pt(a0, -1, ys), col); g.q(pt(a0, 1, ys - d0), pt(a1, 1, ys - d1), pt(a1, -1, ys - d1), pt(a0, -1, ys - d0), col); }
    for (const e of [0, pr.length - 1]) { const [o, d] = pr[e]; e ? g.q(pt(o, 1, ys - d), pt(o, -1, ys - d), pt(o, -1, ys), pt(o, 1, ys), col) : g.q(pt(o, -1, ys - d), pt(o, 1, ys - d), pt(o, 1, ys), pt(o, -1, ys), col); } g.q(pt(-hw, 1, ys), pt(hw, 1, ys), pt(hw, -1, ys), pt(-hw, -1, ys), col);
    if (rail && full && H < 7.5) { const yl = ys - D - .03, q = (u, v) => [x + nx * u + tx * v, yl, z + nz * u + tz * v]; G.plain.q(q(-.7, -.1), q(.7, -.1), q(.7, .1), q(-.7, .1), [1, .88, .70, .95]); if (i % 2 === 0) lights.push(x, yl - .15, z, 30, 26, 20, 16, 1); }
    Geo.tag = 'column'; for (const [o, gy] of cols) { const cx = x + nx * o, cz = z + nz * o, b = rail ? .3 : k === K.GARDINER ? 1.05 : .5, s = rail ? .3 : k === K.GARDINER ? .62 : .5, y0 = gy - .8, h = ys - D - y0 + .05; if (h < .3) continue;
      if (k === K.GARDINER || rail) g.box(cx, y0, cz, nx, nz, b, s, h, col); else { const m = full ? 12 : 6; for (let q = 0; q < m; q++) { const A = q / m * 6.2832, B = (q + 1) / m * 6.2832, p0 = [cx + Math.cos(A) * .55, y0, cz + Math.sin(A) * .55], p1 = [cx + Math.cos(B) * .55, y0, cz + Math.sin(B) * .55]; g.q(p1, p0, [p0[0], y0 + h, p0[2]], [p1[0], y0 + h, p1[2]], col); } }
      if (full) solids?.push({ poly: [[-b, -s], [b, -s], [b, s], [-b, s]].map(([u, v]) => [cx + nx * u + tx * v, cz + nz * u + tz * v]), y0, y1: y0 + h, noTop: true }); }
  }
}

// tunnel portal on the wall of a building the railway runs under: a dark opening in a concrete frame, seen from outside only (trains pass through it)
function portal(g, a, b, y0, y1, L, no) {                          // no: bit 0 / 1 = no frame post at a / b (a track passes there, the opening goes on round the corner)
  const ux = (b[0] - a[0]) / L, uz = (b[2] - a[2]) / L, q = (t, s, y) => [a[0] + ux * t - uz * s, y, a[2] + uz * t + ux * s], cx = (a[0] + b[0]) / 2, cz = (a[2] + b[2]) / 2, DARK = [.018, .018, .02], f = .45;
  Geo.tag = 'portal'; g.q(q(0, .4, y0), q(L, .4, y0), q(L, .4, y1), q(0, .4, y1), DARK);
  Geo.tag = 'portalframe'; g.box(cx - uz * .33, y1, cz + ux * .33, ux, uz, L / 2 + f, .33, f, CONC, true);
  for (const [t, skip] of [[-f / 2, no & 1], [L + f / 2, no & 2]]) { if (skip) continue; const c = q(t, .33, y0); g.box(c[0], y0, c[2], ux, uz, f / 2, .33, y1 - y0, CONC); }
  Geo.tag = 'wall';
}

function misc(G, p, full, solids, lights) {
  const X = (v) => v / XQ - 128, Y = (v) => v / YQ, { conc, plain, ball } = G;
  Geo.tag = 'wall'; if (p.wk) for (let i = 0; i < p.wk.length; i++) { const a = [X(p.wx[i * 2]), 0, X(p.wz[i * 2])], b = [X(p.wx[i * 2 + 1]), 0, X(p.wz[i * 2 + 1])], y0 = Y(p.wy[i * 2]), y1 = Y(p.wy[i * 2 + 1]), k = p.wk[i], L = Math.hypot(b[0] - a[0], b[2] - a[2]); if (L < .05) continue; if (k > 2) { portal(conc, a, b, y0, y1, L, k - 3); continue; } const nx = -(b[2] - a[2]) / L, nz = (b[0] - a[0]) / L, t = k === 2 ? .12 : .3, c = k === 2 ? [.62, .57, .48] : k ? CONC : [.86, .85, .81], q = (u, s, y) => [u[0] + nx * t * s, y, u[2] + nz * t * s];
    conc.q(q(a, 0, y0), q(b, 0, y0), q(b, 0, y1), q(a, 0, y1), c); conc.q(q(b, 0, y0), q(a, 0, y0), q(a, 0, y1), q(b, 0, y1), c); if (k) { conc.q(q(b, 1, y0), q(a, 1, y0), q(a, 1, y1), q(b, 1, y1), c); conc.q(q(a, 1, y0), q(b, 1, y0), q(b, 1, y1), q(a, 1, y1), c); conc.q(q(a, 0, y1), q(b, 0, y1), q(b, 1, y1), q(a, 1, y1), c); conc.q(q(b, 0, y1), q(a, 0, y1), q(a, 1, y1), q(b, 1, y1), c); }
    if (full) { if (k === 2) plain.beam([a[0], y0, a[2]], [a[0], y1 + .1, a[2]], .22, .22, GALV); solids?.push({ poly: [q(a, 0, 0), q(b, 0, 0), q(b, 1, 0), q(a, 1, 0)].map(v => [v[0], v[2]]), y0, y1, noTop: true }); } }
  Geo.tag = 'ugcol'; if (p.ug) for (let i = 0; i < p.ug.length; i++) { const x = X(p.ux[i]), z = X(p.uz[i]), a = p.ua[i] / 32767 * Math.PI, y0 = Y(p.ug[i]) - .3, h = Y(p.uy[i]) - 1.5 - y0; if (h < 1.5) continue; conc.box(x, y0, z, Math.cos(a), Math.sin(a), .3, .3, h, WALK); if (full && i % 2 === 0) { const c = Math.cos(a), s = Math.sin(a), yl = y0 + h - .62, q = (u, v) => [x + c * u - s * v, yl, z + s * u + c * v]; plain.q(q(-.7, -.12), q(.7, -.12), q(.7, .12), q(-.7, .12), [1, .86, .66, .95]); if (i % 4 === 0) lights.push(x, yl - .1, z, 34, 29, 21, 17, 1); } conc.box(x, y0 + h - .55, z, Math.cos(a), Math.sin(a), 3.3, .35, .6, WALK, true); if (full) solids?.push({ poly: [[x - .3, z - .3], [x + .3, z - .3], [x + .3, z + .3], [x - .3, z + .3]], y0, y1: y0 + h, noTop: true }); }
  Geo.tag = 'lid'; if (p.ly) for (let i = 0; i < p.ly.length; i += 3) { const v = [0, 1, 2].map(j => [X(p.lx[i + j]), Y(p.ly[i + j]), X(p.lz[i + j])]), a = v.map(q => ball.v(...q, 0, 1, 0, 30 + q[0], q[2], CONC)); ball.t(...a); const b = v.map(q => conc.v(q[0], q[1] - 1.4, q[2], 0, -1, 0, q[0], q[2], CONC_D)); conc.t(b[0], b[2], b[1]); }
  Geo.tag = 'stair'; if (p.tn && full) { let o = 0; for (let i = 0; i < p.tn.length; i++) { const n = p.tn[i], w = p.tw[i] / 20; for (let j = o; j < o + n - 1; j++) { const a = [X(p.tx[j]), Y(p.ty[j]), X(p.tz[j])], b = [X(p.tx[j + 1]), Y(p.ty[j + 1]), X(p.tz[j + 1])], L = Math.hypot(b[0] - a[0], b[2] - a[2]); if (L < .05) continue; const ux = (b[0] - a[0]) / L, uz = (b[2] - a[2]) / L, dy = b[1] - a[1], m = Math.max(1, Math.min(60, Math.round(Math.abs(dy) / .165)));
      for (let q = 0; q < m; q++) { const f = (q + .5) / m, y = a[1] + dy * (dy > 0 ? (q + 1) / m : q / m) + .03; conc.box(a[0] + (b[0] - a[0]) * f, y - .5, a[2] + (b[2] - a[2]) * f, ux, uz, L / m / 2 + .005, w, .5, q & 1 ? WALK : CONC_L); }
      for (const sd of [-1, 1]) { const ox = -uz * (w - .06) * sd, oz = ux * (w - .06) * sd, A = [a[0] + ox, a[1] + .95, a[2] + oz], B = [b[0] + ox, b[1] + .95, b[2] + oz]; plain.beam(A, B, .05, .05, GALV); for (const e of [A, B]) plain.beam([e[0], e[1] - 1, e[2]], e, .05, .05, GALV); } } o += n; } }
  Geo.tag = 'platform'; if (p.pn) { let o = 0; for (let i = 0; i < p.pn.length; i++) { const n = p.pn[i], k = p.pk[i], h = p.ph[i] / 100, R = []; for (let j = o; j < o + n; j++) R.push([X(p.px[j]), Y(p.py[j]), X(p.pz[j])]); o += n; const wood = k === 2, g = wood ? plain : conc, c = wood ? [.27, .225, .175] : WALK, f = earcut(R.flatMap(q => [q[0], q[2]])), b = R.map(q => g.v(q[0], q[1], q[2], 0, 1, 0, q[0], q[2], c));
    for (let j = 0; j < f.length; j += 3) { const [u, v, w] = [f[j], f[j + 1], f[j + 2]], s = (R[v][0] - R[u][0]) * (R[w][2] - R[u][2]) - (R[v][2] - R[u][2]) * (R[w][0] - R[u][0]); s < 0 ? g.t(b[u], b[v], b[w]) : g.t(b[u], b[w], b[v]); }
    let ar = 0; for (let j = 0; j < n; j++) { const a = R[j], b = R[(j + 1) % n]; ar += a[0] * b[2] - b[0] * a[2]; } const sg = ar > 0 ? 1 : -1;
    for (let j = 0; j < n; j++) { let a = R[j], b = R[(j + 1) % n]; const L = Math.hypot(b[0] - a[0], b[2] - a[2]); if (L < .05) continue; if (sg > 0) [a, b] = [b, a]; g.q([a[0], a[1] - h, a[2]], [b[0], b[1] - h, b[2]], b, a, c); const ix = (b[2] - a[2]) / L, iz = -(b[0] - a[0]) / L;
      if (!wood && full && L > 6) { const e = (u, d) => [u[0] + ix * d, u[1] + .012, u[2] + iz * d]; plain.q(e(a, .1), e(b, .1), e(b, .55), e(a, .55), YELL); }
      if (wood && full) for (let u = 1; u < L; u += 5) plain.box(a[0] + (b[0] - a[0]) * u / L, a[1] - 2.5, a[2] + (b[2] - a[2]) * u / L, 1, 0, .13, .13, 3.1, [.2, .17, .13]); }
    if (!wood && full && k === 0 && !(ox0 === 0 && oz0 === -1024 && R[0][0] > 330 && R[0][0] < 960)) canopy(G, R, solids); } }
  Geo.tag = 'gantry'; if (p.gy && full) for (let i = 0; i < p.gy.length; i++) { const x = X(p.gx[i]), z = X(p.gz[i]), y = Y(p.gy[i]), a = p.ga[i] / 32767 * Math.PI, tx = Math.cos(a), tz = Math.sin(a), nx = -tz, nz = tx, w = p.gw[i] / 10 + .8, at = (o, h, s = 0) => [x + nx * o + tx * s, y + h, z + nz * o + tz * s];
    for (const s of [-w, w]) plain.beam(at(s, -.6), at(s, 7.6), .3, .3, GALV); for (const h of [6.3, 7.4]) for (const s of [-.35, .35]) plain.beam(at(-w, h, s), at(w, h, s), .1, .1, GALV); const m = Math.round(2 * w / 1.4); for (let q = 0; q < m; q++) for (const s of [-.35, .35]) plain.beam(at(-w + 2 * w * q / m, q & 1 ? 6.3 : 7.4, s), at(-w + 2 * w * (q + 1) / m, q & 1 ? 7.4 : 6.3, s), .06, .06, GALV); }
}
/** GO style platform canopy along the long axis of a platform ring */
function canopy(G, R, solids) {
  let cx = 0, cz = 0; for (const q of R) { cx += q[0]; cz += q[2]; } cx /= R.length; cz /= R.length; let xx = 0, xz = 0, zz = 0; for (const q of R) { const a = q[0] - cx, b = q[2] - cz; xx += a * a; xz += a * b; zz += b * b; } const th = .5 * Math.atan2(2 * xz, xx - zz), ux = Math.cos(th), uz = Math.sin(th); let L = 0, W = 0; for (const q of R) { L = Math.max(L, Math.abs((q[0] - cx) * ux + (q[2] - cz) * uz)); W = Math.max(W, Math.abs(-(q[0] - cx) * uz + (q[2] - cz) * ux)); }
  if (L < 40 || W < 1.5) return; const y = R[0][1], n = Math.floor(L * 1.1 / 14), p = (q, o, h) => [cx + ux * q[0] - uz * (q[1] + o), y + h, cz + uz * q[0] + ux * (q[1] + o)], POST = [.16, .18, .17, .1];
  // cross-section of the ring at every bay: the roof follows a curved platform and never reaches past its edge
  const at = (s) => { const c = []; for (let i = 0, j = R.length - 1; i < R.length; j = i++) { const a = (R[j][0] - cx) * ux + (R[j][2] - cz) * uz - s, b = (R[i][0] - cx) * ux + (R[i][2] - cz) * uz - s; if ((a > 0) === (b > 0)) continue; const oa = -(R[j][0] - cx) * uz + (R[j][2] - cz) * ux, ob = -(R[i][0] - cx) * uz + (R[i][2] - cz) * ux; c.push(oa + (ob - oa) * a / (a - b)); } c.sort((a, b) => a - b); let w = 0, o = 0; for (let i = 0; i + 1 < c.length; i += 2) if (c[i + 1] - c[i] > w) { w = c[i + 1] - c[i]; o = (c[i] + c[i + 1]) / 2; } const h = Math.min(w / 2 - .3, 2.6); return h > .7 && w < 18 ? [s, o, h] : null; };
  let last = null; for (let i = -n; i <= n; i++) { const q = at(i * 7); if (!q) { last = null; continue; } G.plain.beam(p(q, 0, 0), p(q, 0, 3.3), .2, .2, POST); for (const d of [-1, 1]) G.plain.beam(p(q, 0, 2.9), p(q, q[2] * .9 * d, 3.45), .1, .16, POST);
    if (last && Math.abs(last[1] - q[1]) < 2) for (const d of [-1, 1]) { const a = last, b = q; G.plain.q(p(a, 0, 3.35), p(b, 0, 3.35), p(b, b[2] * d, 3.6), p(a, a[2] * d, 3.6), [.55, .57, .57, .1]); G.plain.q(p(a, 0, 3.27), p(b, 0, 3.27), p(b, b[2] * d, 3.52), p(a, a[2] * d, 3.52), [.6, .6, .58, 0]); G.plain.beam(p(a, a[2] * d, 3.56), p(b, b[2] * d, 3.56), .06, .2, [.05, .2, .12, .1]); } last = q; }
}

function farMesh(p) {          // whole city: one mesh per 4 km block, quads tagged by tile so near tiles can hide them
  const B = new Map(), get = (x, z) => { const bx = Math.floor(x / 4096), bz = Math.floor(z / 4096), k = bx + '_' + bz; if (!B.has(k)) B.set(k, { bx, bz, g: new Geo(), tag: [] }); return B.get(k); }; let o = 0;
  const DK = [.115, .113, .11], SD = [.36, .355, .34], UN = [.17, .17, .165];
  for (let i = 0; i < p.n.length; i++) { const n = p.n[i], k = p.k[i], th = Math.max(.8, THICK[k] || 1); for (let j = o; j < o + n - 1; j++) { const b = get(p.x[j], p.z[j]), X = b.bx * 4096, Z = b.bz * 4096, at = (q, s, dy) => { const a = p.a[q] / 32767 * Math.PI, d = s < 0 ? -p.l[q] / 10 : p.r[q] / 10; return [p.x[q] - X - Math.sin(a) * d, p.y[q] / 100 + dy, p.z[q] - Z + Math.cos(a) * d]; }, m0 = b.g.m, top = k === 3 || k === 5 ? [.17, .155, .14] : k === 4 ? SD : DK, ds = p.y[j] - p.g[j] < 200 ? -Math.max(.5, (p.y[j] - p.g[j]) / 100) : -th;
    b.g.q(at(j, -1, 0), at(j, 1, 0), at(j + 1, 1, 0), at(j + 1, -1, 0), top); b.g.q(at(j + 1, 1, ds), at(j, 1, ds), at(j, 1, .8), at(j + 1, 1, .8), SD); b.g.q(at(j, -1, ds), at(j + 1, -1, ds), at(j + 1, -1, .8), at(j, -1, .8), SD); b.g.q(at(j, 1, -th), at(j, -1, -th), at(j + 1, -1, -th), at(j + 1, 1, -th), UN);
    b.tag.push([Math.floor((p.x[j] + p.x[j + 1]) / 2048), Math.floor((p.z[j] + p.z[j + 1]) / 2048), m0, b.g.m]); } o += n; }
  for (let i = 0; i < p.bx.length; i++) { const x = p.bx[i], z = p.bz[i], b = get(x, z), m0 = b.g.m, a = p.ba[i] / 32767 * Math.PI, y = p.by[i] / 100, w = p.bw[i] / 10, k = p.bk[i]; b.g.box(x - b.bx * 4096, y - 40, z - b.bz * 4096, -Math.sin(a), Math.cos(a), w * .3, .55, 40 - (THICK[k] || 1), SD); b.tag.push([Math.floor(x / 1024), Math.floor(z / 1024), m0, b.g.m]); }
  return [...B.values()].map(b => { b.tag.sort((a, c) => a[0] - c[0] || a[1] - c[1]); const g = b.g.out(); return { bx: b.bx, bz: b.bz, g, tag: b.tag }; });
}

let ox0 = 0, oz0 = 0;
onmessage = (ev) => {
  const { id, type, pack, full } = ev.data; ox0 = ev.data.ox; oz0 = ev.data.oz; let out, tr = [];
  try {
    if (type === 'far') { out = farMesh(pack); }
    else {
      const G = type === 'special' || full ? { conc: new Geo(), road: new Geo(), ball: new Geo(), plain: new Geo() } : (() => { const conc = new Geo(), plain = new Geo(), ball = new Geo(); return { conc, plain, ball, road: new Geo() }; })(), lights = [], solids = full ? [] : null;
      if (type === 'special') special(G, pack, lights);
      else { for (const s of strips(pack)) strip(G, s, full, full ? lights : null, solids); bents(G, pack, full, solids, lights); misc(G, pack, full, solids, lights); if (full) railside(G, pack, solids); }
      out = { solids, lights: new Float32Array(lights) }; for (const k in G) { out[k] = G[k].out(); if (out[k] && type !== 'special') { const c = chunk(out[k].p, out[k].i, 128, 8); out[k].i = c.idx; out[k].cells = c.cells; } if (out[k]) tr.push(out[k].p.buffer, out[k].no.buffer, out[k].uv.buffer, out[k].c.buffer, out[k].i.buffer); }
    }
    postMessage({ id, out }, tr);
  } catch (e) { postMessage({ id, err: String(e.stack || e) }); }
};
