// Builds merged geometry for one cell at one level of detail, and wire ribbons. Messages: tile, drop, node, wires.
import { Geo } from './geo.js';
import * as PM from './models_poles.js';
import * as SM from './models_street.js';
const TILES = new Map(), CACHE = new Map(); let TYPES = [], T = {};
const TALL = new Set('lamp_cobra lamp_cobra2 lamp_acorn lamp_twin lamp_led lamp_quay lamp_highmast lamp_lot lamp_path lamp_field hydro_pole sig_pole tram_pole plain_pole tower crane mast pxo shelter info_totem foodtruck playground flagpole goal_soccer sigarm sighead panel'.split(' '));
const SMALL = new Set(['ring_post', 'bike', 'hydrant', 'rack', 'bikeshare', 'patio', 'bench_park', 'bench', 'planter', 'paystation', 'mailbox', 'sighead', 'pedhead', 'lamp_twin', 'lamp_acorn']);      // from 40 m on the simplest shape is enough
const BIG = new Set(['tower', 'crane', 'mast', 'lamp_highmast']);
export function model(name, v, s, q) {
  const k = name + '|' + v + '|' + s + '|' + q; let m = CACHE.get(k); if (m) return m;
  const f = PM[name] || SM[name], g = new Geo(q); if (!f) { console.warn('furniture: no model', name); CACHE.set(k, {}); return {}; }
  try { f(g, v, s); } catch (e) { console.error('model', k, e); } m = g.bake(); CACHE.set(k, m); return m;
}
const h01 = (x, z, k = 0) => { let h = Math.imul(Math.round(x * 8), 374761393) ^ Math.imul(Math.round(z * 8), 668265263) ^ Math.imul(k + 1, 1274126177); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
/** compound items -> flat instance list {name,v,s,x,y,z,yaw,sx,i (item or panel it came from)} */
export function expand(d) {
  const out = [], add = (name, v, s, x, y, z, yaw, sx = 1) => out.push({ name, v, s, x, y, z, yaw, sx, i: src }); let src = 0;
  for (let i = 0; i < d.t.length; i++) { src = i; const n = TYPES[d.t[i]], x = d.x[i], y = d.y[i], z = d.z[i], yaw = d.r[i], v = d.v[i], s = d.s[i], c = Math.cos(yaw), e = Math.sin(yaw), L = (a, b) => [x + a * c + b * e, z - a * e + b * c]; if (y < -900) continue;
    if (n === 'ring_post') { add(n, 0, 0, x, y, z, yaw); for (let k = 0; k < Math.min(2, v); k++) { const h = h01(x, z, k), p = L((h - 0.5) * 0.35, k ? -0.17 : 0.17); add('bike', h * 8 | 0, 0, p[0], y, p[1], yaw + (h > 0.5 ? Math.PI : 0) + (h - 0.5) * 0.12); } }
    else if (n === 'rack') { const m = Math.max(2, Math.round(s / 10 / 0.75)); add(n, 0, s, x, y, z, yaw); for (let k = 0; k < m; k++) { const h = h01(x, z, k); if (h < 0.5) { const p = L(-s / 20 + (k + 0.62) * s / 10 / m, 0); add('bike', h * 16 | 0, 0, p[0], y, p[1], yaw + Math.PI / 2); } } }
    else if (n === 'bikeshare') { add(n, 0, s, x, y, z, yaw); for (let k = 0; k < s; k++) if (h01(x, z, k) < 0.55) { const p = L((k + 0.5 - s / 2) * 0.78, 0.5); add('bike', 8, 0, p[0], y + 0.03, p[1], yaw + Math.PI / 2); } }
    else add(n, v, s, x, y, z, yaw); }
  if (d.heads) for (const h of d.heads) { if (h.y < -900) continue; src = h.p ?? -1; if (h.k < 2) { const L = Math.max(0.5, Math.round(h.l * 2) / 2); add('sigarm', L, 0, h.x, h.y, h.z, h.ar); add('sighead', 0, 0, h.x + Math.sin(h.ar) * L, h.y, h.z + Math.cos(h.ar) * L, h.fr); } else add('pedhead', 0, 0, h.x, h.y, h.z, h.fr); }
  if (d.pn) for (let i = 0; i < d.pn.length; i += 7) { src = i / 7; add('panel', d.pn[i + 5], d.pn[i + 6], d.pn[i], d.pn[i + 1], d.pn[i + 2], d.pn[i + 3], d.pn[i + 4] / 2.4); }
  return out;
}
function node(o) {
  const tl = TILES.get(o.k); if (!tl) return null; const list = [], x1 = o.x0 + o.size, z1 = o.z0 + o.size;
  for (const i of tl.inst) { if (i.x < o.x0 || i.x >= x1 || i.z < o.z0 || i.z >= z1) continue; if (o.big ? !BIG.has(i.name) : o.q === 2 && !TALL.has(i.name)) continue; if (o.q === 2 && i.name === 'panel' && ![1, 5, 6, 7, 8, 4].includes(i.v)) continue; list.push([i, i.name === 'panel' && i.v === 4 && o.q === 2 ? model(i.name, i.v, i.s, 2) : model(i.name, i.v, i.s, i.name === 'crane' || i.name === 'tower' ? (o.q === 0 ? 0 : o.big ? 2 : 1) : o.q === 1 && SMALL.has(i.name) ? 2 : o.q)]); }
  const res = {}, tr = [];
  for (const st of ['solid', 'glass', 'mesh']) {
    let nv = 0, ni = 0; for (const [, m] of list) if (m[st]) { nv += m[st].p.length / 3; ni += m[st].i.length; } if (!ni) continue;
    const p = new Float32Array(nv * 3), n = new Int8Array(nv * 4), c = new Uint8Array(nv * 4), a = new Uint8Array(nv * 4), u = new Float32Array(nv * 2), ix = new Uint32Array(ni); let V = 0, I = 0, y0 = 1e9, y1 = -1e9, a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9;
    for (const [it, m] of list) { const g = m[st]; if (!g) continue; const k = g.p.length / 3, C = Math.cos(it.yaw), S = Math.sin(it.yaw), sx = it.sx, id = h01(it.x, it.z, 9) * 255 | 0;
      for (let j = 0; j < k; j++) { const x = g.p[j * 3] * sx, z = g.p[j * 3 + 2], w = V + j; p[w * 3] = x * C + z * S + it.x - o.x0; const Y = p[w * 3 + 1] = g.p[j * 3 + 1] + it.y; p[w * 3 + 2] = -x * S + z * C + it.z - o.z0; if (Y < y0) y0 = Y; if (Y > y1) y1 = Y; { const X = p[w * 3], Z = p[w * 3 + 2]; if (X < a0) a0 = X; if (X > a1) a1 = X; if (Z < b0) b0 = Z; if (Z > b1) b1 = Z; } const nx = g.n[j * 4], nz = g.n[j * 4 + 2]; n[w * 4] = nx * C + nz * S; n[w * 4 + 1] = g.n[j * 4 + 1]; n[w * 4 + 2] = -nx * S + nz * C; a[w * 4 + 3] = g.a[j * 4 + 3] || id; }
      c.set(g.c, V * 4); for (let j = 0; j < k; j++) { const w = (V + j) * 4; a[w] = g.a[j * 4]; a[w + 1] = g.a[j * 4 + 1]; a[w + 2] = g.a[j * 4 + 2]; } u.set(g.u, V * 2); if (sx !== 1) for (let j = 0; j < k; j++) u[(V + j) * 2] = g.a[j * 4 + 2] === 3 ? g.u[j * 2] : g.u[j * 2] * sx; for (let j = 0; j < g.i.length; j++) ix[I + j] = g.i[j] + V; V += k; I += g.i.length; }
    res[st] = { p, n, c, a, u, i: ix, y0, y1, x0: a0, x1: a1, z0: b0, z1: b1 }; tr.push(p.buffer, n.buffer, c.buffer, a.buffer, u.buffer, ix.buffer);
  }
  return [res, tr];
}
const WC = [[0.009, 0x77], [0.016, 0x18], [0.024, 0x14], [0.034, 0x12], [0.018, 0x8c], [0.011, 0x86], [0.0075, 0x30], [0.007, 0x2a]];      // radius, grey per class; 6 contact wire, 7 span wire
function wires(o) {
  const tl = TILES.get(o.k); if (!tl) return null; const d = tl.d, S = [], x1 = o.x0 + o.size, z1 = o.z0 + o.size, inn = (x, z) => x >= o.x0 && x < x1 && z >= o.z0 && z < z1;
  const pole = (i) => ({ x: d.ax[i], y: d.ay[i], z: d.az[i], r: d.ar[i], v: d.av[i], s: d.as[i], t: d.at[i] });
  for (let i = 0; i < d.wa.length; i++) { const a = pole(d.wa[i]), b = pole(d.wb[i]), tw = TYPES[a.t] === 'tower'; if (tw !== !!o.big || a.y < -900 || b.y < -900 || !inn(a.x, a.z)) continue;
    const A = tw ? PM.towerWires(a.v, a.s) : PM.hydroWires(a.v, a.s), B = tw ? PM.towerWires(b.v, b.s) : PM.hydroWires(b.v, b.s), sg = Math.cos(a.r - b.r) < 0 ? -1 : 1, len = Math.hypot(a.x - b.x, a.z - b.z);
    A.forEach((p, j) => { let q = B[j]; if (!q || q[3] !== p[3]) { q = B.find(w => w[3] === p[3]) || B[0]; } if (!tw && j >= 7) return; const pa = [a.x + p[2] * Math.sin(a.r), a.y + p[1], a.z + p[2] * Math.cos(a.r)], qz = q[2] * (p[3] === 0 || tw ? sg : 1), pb = [b.x + qz * Math.sin(b.r), b.y + q[1], b.z + qz * Math.cos(b.r)]; S.push([pa, pb, tw ? len * len / 9500 : 0.18 + len * [0.008, 0.013, 0.012, 0.014][p[3]] * (1 + 0.4 * h01(a.x, a.z, j)), p[3]]); }); }
  if (!o.big) { for (let i = 0; i < d.pi.length; i++) { const a = pole(d.pi[i]); if (a.y < -900 || !inn(a.x, a.z)) continue; const e = [a.x + d.pd[i * 3] * 0.25, a.y + d.pd[i * 3 + 2] * 0.1, a.z + d.pd[i * 3 + 1] * 0.25], y = a.y + a.s / 10; S.push([[a.x, y - 2.2, a.z], e, 0.35, 1], [[a.x, y - 3.6, a.z], [e[0], e[1] - 0.25, e[2]], 0.4, 0]); }
    for (let i = 0; i < d.wk.length; i++) { const w = d.w.subarray(i * 6, i * 6 + 6), k = 1 / 16; if (!inn(w[0] * k, w[2] * k)) continue; S.push([[w[0] * k, w[1] * k, w[2] * k], [w[3] * k, w[4] * k, w[5] * k], d.ws[i] * 0.02, d.wk[i] ? 7 : 6]); } }
  if (!S.length) return null; let nv = 0, ni = 0; const N = S.map(w => { const L = Math.hypot(w[0][0] - w[1][0], w[0][2] - w[1][2]); const n = w[2] < 0.06 ? 1 : o.big ? 8 : L > 25 ? 6 : 4; nv += (n + 1) * 2; ni += n * 6; return n; });
  const p = new Float32Array(nv * 3), t = new Int8Array(nv * 4), a = new Uint8Array(nv * 4), ix = new Uint32Array(ni); let V = 0, I = 0, y0 = 1e9, y1 = 0;
  S.forEach(([A, B, sag, cl], q) => { const n = N[q], [r, c] = WC[cl], dx = B[0] - A[0], dy = B[1] - A[1], dz = B[2] - A[2]; for (let i = 0; i <= n; i++) { const f = i / n, y = A[1] + dy * f - sag * 4 * f * (1 - f), ty = dy - sag * 4 * (1 - 2 * f), l = Math.hypot(dx, ty, dz) || 1; y0 = Math.min(y0, y); y1 = Math.max(y1, y); for (let s = 0; s < 2; s++) { const w = V + i * 2 + s; p[w * 3] = A[0] + dx * f - o.x0; p[w * 3 + 1] = y; p[w * 3 + 2] = A[2] + dz * f - o.z0; t[w * 4] = dx / l * 127; t[w * 4 + 1] = ty / l * 127; t[w * 4 + 2] = dz / l * 127; t[w * 4 + 3] = s ? 127 : -127; a[w * 4] = r * 4000; a[w * 4 + 1] = c; } if (i < n) { const b = V + i * 2; ix.set([b, b + 1, b + 3, b, b + 3, b + 2], I); I += 6; } } V += (n + 1) * 2; });
  let x0 = 1e9, xx = -1e9, z0 = 1e9, zz = -1e9; for (let i = 0; i < p.length; i += 3) { x0 = Math.min(x0, p[i]); xx = Math.max(xx, p[i]); z0 = Math.min(z0, p[i + 2]); zz = Math.max(zz, p[i + 2]); }
  return [{ p, t, a, i: ix, y0, y1, x0, x1: xx, z0, z1: zz }, [p.buffer, t.buffer, a.buffer, ix.buffer]];
}
onmessage = ({ data: m }) => {
  if (m.cmd === 'init') { TYPES = m.types; return; }
  if (m.cmd === 'tile') { TILES.set(m.k, { inst: expand(m.d), d: m.d }); return; }
  if (m.cmd === 'drop') { TILES.delete(m.k); return; }
  let r = null; try { r = m.cmd === 'node' ? node(m) : wires(m); } catch (e) { console.error('furniture worker', e); } postMessage({ id: m.id, r: r && r[0] }, r ? r[1] : []);
};
