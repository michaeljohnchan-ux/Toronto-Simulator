#!/usr/bin/env node
/* Build step: the two places where streetcars dive into a tunnel, Queens Quay east of Bay Street and Spadina Avenue south of Bloor. The lidar saw only a dent in the street there.
   node tools/build-portals.mjs    reads public/data/transit/net.bin, writes public/data/transit/portals.json and the two openings in public/data/structures/trenches.json (the ground mesh leaves them out).
   Afterwards run pipeline/tram_routes.py (it lays the routes on the ramps). Drawn by src/modules/transit/portals.js. */
import fs from 'fs'; import { net, heightAt, ground, TILE } from './rail-lib.mjs';
const OUT = new URL('../public/data/transit/portals.json', import.meta.url), TR = new URL('../public/data/structures/trenches.json', import.meta.url), R = await net(), o = {}, r2 = (v) => +v.toFixed(2);
// name, track going down (route, leg), a point of the mouth, metres of ramp in front of it
const P = [['Queens Quay', '510', [797, 159.6], 64], ['Spadina', '510', [-1343.4, -2537.5], 62]], HALF = 2.35, CLEAR = 4.75, IN = 12, H = 2;
const old = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, 'utf8')).map(p => p.poly) : [], mid = (q) => [q.reduce((a, p) => a + p[0], 0) / q.length, q.reduce((a, p) => a + p[1], 0) / q.length];
const at = (x, z) => ground(Math.floor(x / TILE), Math.floor(z / TILE), 0, []).surf(x, z), res = [];
for (const [name, id, M, LEN] of P) {
  // both tracks near the mouth: D goes down, U comes up
  const T = []; for (const r of R) if (r.id === id) for (const L of r.legs) { let b = null; for (let s = 0; s < L.len; s += .5) { L.at(s, o); const d = Math.hypot(o.x - M[0], o.z - M[1]); if (d < 9) { L.at(s - 25, o); const h0 = o.y; L.at(s + 25, o); const down = o.y < h0; b = T.find(t => t.L === L && t.down === down); if (!b) T.push(b = { L, s, d, down }); else if (d < b.d) { b.d = d; b.s = s; } } } }
  const D = T.find(t => t.down), U = T.find(t => !t.down); if (!D || !U) throw Error(name + ': two tracks expected, found ' + T.length); const E = [];
  for (let k = -LEN; k <= IN + 1e-6; k += H) { D.L.at(D.s + k, o); const a = [o.x, o.z], n = [-o.dz, o.dx]; let b = null, bd = 1e9; for (let q = -20; q <= 20; q += .1) { U.L.at(U.s - k + q, o); const d = Math.abs((o.x - a[0]) * n[1] - (o.z - a[1]) * n[0]) + (Math.hypot(o.x - a[0], o.z - a[1]) > 12 ? 99 : 0); if (d < bd) { bd = d; b = [o.x, o.z]; } }
    const g = Math.sign((b[0] - a[0]) * n[0] + (b[1] - a[1]) * n[1]); E.push({ k, a, b, l: [a[0] - n[0] * g * HALF, a[1] - n[1] * g * HALF], r: [b[0] + n[0] * g * HALF, b[1] + n[1] * g * HALF] }); }
  // street level beside the ramp: the dent of the lidar is left out (level at both ends, straight between)
  const lev = (e) => Math.max(...[e.l, e.r].map(p => heightAt(...p))), g0 = (at(...E[0].a) + at(...E[0].b)) / 2, m = E.findIndex(e => e.k >= 0), g1 = Math.max(lev(E.at(-1)), lev(E[m])), f = (t) => { const e = .14; return t < e ? t * t / (2 * e) / (1 - e) : t > 1 - e ? 1 - (1 - t) ** 2 / (2 * e) / (1 - e) : (t - e / 2) / (1 - e); };
  const st = E.map(e => { const t = Math.min(1, (e.k + LEN) / LEN), rim = [e.l, e.r].map((p, i) => { const q = i ? e.r : e.l, c = i ? e.b : e.a, u = Math.hypot(q[0] - c[0], q[1] - c[1]), h = at(q[0] + (q[0] - c[0]) / u * .3, q[1] + (q[1] - c[1]) / u * .3); return Number.isFinite(h) ? h : g0 + (g1 - g0) * t; }); return [...e.l, ...e.a, ...e.b, ...e.r, g0 + (g1 - CLEAR - g0) * f(t) - Math.max(0, e.k) * .03, Math.max(rim[0], g0 + (g1 - g0) * t), Math.max(rim[1], g0 + (g1 - g0) * t)].map(r2); });
  const open = E.filter(e => e.k <= 0), poly = [...open.map(e => e.l), ...open.map(e => e.r).reverse()].map(p => p.map(r2)), grade = Math.max(...st.slice(1).map((s, i) => (st[i][8] - s[8]) / H)); res.push({ name, mouth: m, st, poly });
  console.log(name, 'ramp', LEN, 'm from', g0.toFixed(2), 'to', st[m][8], 'street', g1.toFixed(2), 'steepest', (grade * 100).toFixed(1) + '%', 'width', Math.min(...E.map(e => Math.hypot(e.l[0] - e.r[0], e.l[1] - e.r[1]))).toFixed(1), Math.max(...E.map(e => Math.hypot(e.l[0] - e.r[0], e.l[1] - e.r[1]))).toFixed(1));
}
fs.writeFileSync(OUT, JSON.stringify(res)); const T = JSON.parse(fs.readFileSync(TR, 'utf8')).filter(q => ![...old, ...res.map(p => p.poly)].some(p => { const a = mid(p), b = mid(q); return Math.hypot(a[0] - b[0], a[1] - b[1]) < 12; })); fs.writeFileSync(TR, JSON.stringify([...T, ...res.map(p => p.poly)])); console.log('trenches', T.length, '+', res.length);
