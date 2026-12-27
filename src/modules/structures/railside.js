// Railway furniture from the arrays qk qx qz qy qa qw (pipeline/build_rail_details.py), merged into the painted-metal and concrete meshes of a near tile: no extra draw calls.
import { Geo } from './geo.js';
import { XQ, YQ } from './consts.js';
const GALV = [.45, .47, .48, .25], STEEL = [.10, .095, .09, .2], WORN = [.36, .35, .34, .4], BLACK = [.03, .03, .033, .05], CAB = [.52, .54, .53, .12], WHITE = [.78, .78, .75, 0], RED = [.55, .045, .03, 0], CONC = [.72, .71, .68], ON = { r: [1, .08, .04, .95], g: [.08, 1, .42, .95], y: [1, .62, .08, .95] };

export function railside(G, p, solids) {
  if (!p.qk) return; const { plain, conc } = G;
  for (let i = 0; i < p.qk.length; i++) {
    const k = p.qk[i], x = p.qx[i] / XQ - 128, z = p.qz[i] / XQ - 128, y = p.qy[i] / YQ, a = p.qa[i] / 32767 * Math.PI, w = p.qw[i] / 10, tx = Math.cos(a), tz = Math.sin(a), at = (s, o, h) => [x + tx * s - tz * o, y + h, z + tz * s + tx * o];      // s along the track, o to its right
    const box = (g, s, o, h, l, b, H, c, under) => { const q = at(s, o, h); g.box(q[0], q[1], q[2], tx, tz, l / 2, b / 2, H, c, under); };
    const solid = (s0, s1, o0, o1, h0, h1) => solids?.push({ poly: [at(s0, o0, 0), at(s1, o0, 0), at(s1, o1, 0), at(s0, o1, 0)].map(v => [v[0], v[2]]), y0: y + h0, y1: y + h1, noTop: true });
    Geo.tag = 'railside';
    if (k === 0) {
      for (const o of [-w, w]) { for (const s of [-.4, .4]) plain.beam(at(s, o, -1.6), at(s, o, 7.7), .16, .16, GALV); for (let h = 0; h < 7; h += 1.4) plain.beam(at(h % 2.8 ? .4 : -.4, o, h), at(h % 2.8 ? -.4 : .4, o, h + 1.4), .06, .06, GALV); solid(-.5, .5, o - .12, o + .12, -1.6, 7.7); }
      for (const h of [6.65, 7.6]) for (const s of [-.4, .4]) plain.beam(at(s, -w, h), at(s, w, h), .11, .11, GALV);
      const m = Math.max(4, Math.round(w)), d = 2 * w / m; for (let q = 0; q < m; q++) for (const s of [-.4, .4]) plain.beam(at(s, -w + d * q, q & 1 ? 7.6 : 6.65), at(s, -w + d * (q + 1), q & 1 ? 6.65 : 7.6), .05, .05, GALV);
      box(plain, 0, 0, 7.66, .7, 2 * w, .05, STEEL); plain.beam(at(.42, -w, 8.65), at(.42, w, 8.65), .05, .05, GALV); for (let q = 0; q <= m; q += 2) plain.beam(at(.42, -w + d * q, 7.7), at(.42, -w + d * q, 8.65), .05, .05, GALV);
    } else if (k === 8) {                             // faces the train that comes along +t
      box(plain, -.62, 0, 7.5, .12, .62, 1.5, BLACK, true); const on = 'grrry'[i % 5]; ['g', 'y', 'r'].forEach((c, j) => { const lit = c === on, h = 8.7 - j * .44, q = (o, v) => at(-.69, o, h + v); plain.q(q(-.12, -.12), q(.12, -.12), q(.12, .12), q(-.12, .12), lit ? ON[c] : [.05, .05, .05, 0]); });
    } else if (k === 1) {
      box(conc, 0, 0, -.1, .45, .45, .28, CONC); box(plain, 0, 0, .18, .26, .34, .62, BLACK); for (const [h, c] of [[.6, i % 3 ? ON.r : BLACK], [.34, i % 3 ? BLACK : ON.g]]) { const q = (o, v) => at(-.135, o, h + v); plain.q(q(-.09, -.09), q(.09, -.09), q(.09, .09), q(-.09, .09), c); }
    } else if (k === 2) {                             // the track is on the left (-o)
      box(plain, 0, 0, .1, 1.15, .42, .3, CAB); for (const s of [-.22, .22]) plain.beam(at(s, 0, .2), at(s, -2.62, .2), .05, .04, STEEL);
    } else if (k === 7) {
      box(plain, 0, 0, .2, 2.3, .3, .135, WORN); for (const o of [-.21, .21]) box(plain, -.5, o, .2, 1.9, .06, .14, WORN);
    } else if (k === 3) {
      for (const o of [-.72, .72]) { plain.beam(at(-.1, o, .1), at(-.1, o, 1.3), .16, .16, STEEL); plain.beam(at(-1.7, o, .34), at(-.1, o, 1.1), .12, .12, STEEL); } for (let q = 0; q < 6; q++) box(plain, -.22, -1.1 + (q + .5) * .3667, .95, .12, .3667, .36, q & 1 ? WHITE : RED, true); solid(-.5, .1, -1.15, 1.15, 0, 1.35);
    } else if (k === 4) {                             // fence panel from here to +w; the track is on its left (-o), the concrete lid of the cable trough on that side
      const lid = i & 1 ? CONC : [.66, .65, .62], flat = (h, d) => { plain.q(at(0, 0, h - d), at(w, 0, h - d), at(w, 0, h + d), at(0, 0, h + d), GALV); plain.q(at(w, 0, h - d), at(0, 0, h - d), at(0, 0, h + d), at(w, 0, h + d), GALV); };
      plain.beam(at(0, 0, -.35), at(0, 0, 1.85), .07, .07, GALV); for (const h of [.4, 1.05, 1.8]) flat(h, h > 1.5 ? .03 : .018);
      conc.q(at(0, -.5, .12), at(w, -.5, .12), at(w, -.9, .12), at(0, -.9, .12), lid); conc.q(at(w, -.9, -.12), at(0, -.9, -.12), at(0, -.9, .12), at(w, -.9, .12), lid); solid(0, w, -.05, .05, -.4, 1.85);
    } else if (k === 5) { box(plain, 0, 0, -.2, .1, .14, 1.15, WHITE); box(plain, 0, 0, .95, .11, .15, .12, BLACK); }
    else if (k === 6) { box(conc, 0, 0, -.5, 1.5, 1, .62, CONC); box(plain, 0, 0, .12, 1.3, .75, 1.75, CAB); box(plain, 0, 0, 1.87, 1.42, .87, .07, GALV); solid(-.7, .7, -.45, .45, -.5, 1.9); }
  }
  Geo.tag = '';
}
