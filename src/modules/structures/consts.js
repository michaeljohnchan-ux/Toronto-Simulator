// Strip kinds (mirrors pipeline/build_structures.py KIND) and shared dimensions.
export const K = { ROAD: 0, GARDINER: 1, MOTORWAY: 2, RAIL: 3, FOOT: 4, TRACK: 5, SUBWAY: 6, TRAM: 7, SKYWALK: 8, EMBED: 9, BLOOR: 10, HUMBER: 11, QUEEN: 12, BROCK: 13, LUZ: 14, GARRISON: 15, CHERRY: 16, LEASIDE: 17, GLEN: 18, MILLENNIUM: 19, CHERRY_S: 20, COMM: 21 };
export const THICK = { 0: 1.35, 1: 1.85, 2: 1.6, 3: 1.5, 4: .45, 5: 1.5, 6: 1.5, 7: 1.2, 8: .6, 9: 0, 10: .9, 11: .6, 12: 1.2, 13: 1.0, 14: .6, 15: .6, 16: .9, 17: .8, 18: .7, 19: .6, 20: .9, 21: .9 };
export const XQ = 50, YQ = 100, SHARED = 0, FREE = 1, GRADE = 2;
/** decode the strips of a tile pack into flat arrays: x,z,y (tile-local), tx,tz tangent, l,r extents, yl,yr edge heights, el,er edge type, e elevated, g lowest ground; per segment j -> j+1: m underside, sk skipped (deck: the ground draws it; track: street crossing, rails only) */
export const FILL = 0, SLAB = 1, GIRDERS = 2;
export function strips(p, raw = false) {
  const out = []; if (!p.rn) return out; let o = 0;
  for (let i = 0; i < p.rn.length; i++) {
    const n = p.rn[i], s = { kind: p.rk[i], base: p.rb[i], n, w: p.rw[i] / 10, lanes: p.rl[i], ow: p.ro[i], d0: p.rd[i], end0: p.rf[i] & 1, end1: p.rf[i] >> 1 & 1, link: p.rf[i] >> 2 & 1, mway: p.rf[i] >> 3 & 1 };
    for (const k of ['x', 'y', 'z', 'tx', 'tz', 'l', 'r', 'yl', 'yr', 'g', 'd']) s[k] = new Float32Array(n); s.el = new Uint8Array(n); s.er = new Uint8Array(n); s.e = new Uint8Array(n); s.m = new Uint8Array(n); s.sk = new Uint8Array(n);
    for (let j = 0; j < n; j++, o++) {
      const a = p.sa[o] / 32767 * Math.PI, y = p.sy[o] / YQ; s.x[j] = p.sx[o] / XQ - 128; s.z[j] = p.sz[o] / XQ - 128; s.y[j] = y; s.tx[j] = Math.cos(a); s.tz[j] = Math.sin(a); s.l[j] = p.sl[o] / 10; s.r[j] = p.sr[o] / 10; s.yl[j] = y + p.dl[o] / 50; s.yr[j] = y + p.dr[o] / 50;
      s.el[j] = p.se[o] & 3; s.er[j] = p.se[o] >> 2 & 3; s.e[j] = p.se[o] >> 4 & 1; s.m[j] = p.se[o] >> 5 & 3; s.sk[j] = p.se[o] >> 7; s.g[j] = p.sg[o] / YQ; s.d[j] = j ? s.d[j - 1] + Math.hypot(s.x[j] - s.x[j - 1], s.z[j] - s.z[j - 1]) : 0;
    }
    out.push(raw || s.base !== K.TRACK && s.base !== K.SUBWAY && s.kind !== K.EMBED ? s : curve(s));
  }
  return out;
}
/** direction of a track at every station: the ends keep the measured one (shared with the next piece), in between the circle through three points */
export function tangents(s) {
  const n = s.n, T = new Float32Array(n * 2); T[0] = s.tx[0]; T[1] = s.tz[0]; T[2 * n - 2] = s.tx[n - 1]; T[2 * n - 1] = s.tz[n - 1];
  for (let j = 1; j < n - 1; j++) { const ax = s.x[j] - s.x[j - 1], az = s.z[j] - s.z[j - 1], bx = s.x[j + 1] - s.x[j], bz = s.z[j + 1] - s.z[j], A = Math.hypot(ax, az) || 1e-3, B = Math.hypot(bx, bz) || 1e-3, x = ax / A * B + bx / B * A, z = az / A * B + bz / B * A, l = Math.hypot(x, z) || 1; T[2 * j] = x / l; T[2 * j + 1] = z / l; } return T;
}
/** point on the curved track between stations j and j + 1 (0 <= t <= 1): [x, z, dx, dz]. Trains (tools/fix-rail-net.mjs) and rails use this one definition. */
export function bend(s, T, j, t) {
  const x0 = s.x[j], z0 = s.z[j], x1 = s.x[j + 1], z1 = s.z[j + 1], L = Math.hypot(x1 - x0, z1 - z0) || 1e-3, t2 = t * t, t3 = t2 * t, a = 2 * t3 - 3 * t2 + 1, b = (t3 - 2 * t2 + t) * L, c = 3 * t2 - 2 * t3, d = (t3 - t2) * L, e = 6 * (t2 - t), f = (3 * t2 - 4 * t + 1) * L, g = (3 * t2 - 2 * t) * L;
  const dx = e * (x0 - x1) + f * T[2 * j] + g * T[2 * j + 2], dz = e * (z0 - z1) + f * T[2 * j + 1] + g * T[2 * j + 3], l = Math.hypot(dx, dz) || 1; return [a * x0 + b * T[2 * j] + c * x1 + d * T[2 * j + 2], a * z0 + b * T[2 * j + 1] + c * z1 + d * T[2 * j + 3], dx / l, dz / l];
}
/** rails bend in curves: stations are added wherever the direction turns by more than half a degree within a piece */
function curve(s) {
  const n = s.n, T = tangents(s), m = new Uint8Array(n); let N = n;
  for (let j = 0; j < n - 1; j++) { const dx = s.x[j + 1] - s.x[j], dz = s.z[j + 1] - s.z[j], L = Math.hypot(dx, dz), A = (i) => L > .01 ? Math.asin(Math.min(1, Math.abs(T[2 * i] * dz - T[2 * i + 1] * dx) / L)) : 0, a = A(j) + A(j + 1); m[j] = a < .01 ? 1 : Math.max(1, Math.min(8, Math.ceil(a / .022), Math.floor(L / 2))); N += m[j] - 1; }
  if (N === n) return s; const o = { ...s, n: N }; for (const k of ['x', 'y', 'z', 'tx', 'tz', 'l', 'r', 'yl', 'yr', 'g', 'd']) o[k] = new Float32Array(N); for (const k of ['el', 'er', 'e', 'm', 'sk']) o[k] = new Uint8Array(N); let q = 0;
  for (let j = 0; j < n; j++) for (let i = 0; i < Math.max(1, m[j]); i++, q++) {
    const t = i / Math.max(1, m[j]), k = i ? j + 1 : j, B = i ? bend(s, T, j, t) : [s.x[j], s.z[j], T[2 * j], T[2 * j + 1]]; o.x[q] = B[0]; o.z[q] = B[1]; o.tx[q] = B[2]; o.tz[q] = B[3]; for (const f of ['y', 'l', 'r', 'yl', 'yr', 'g', 'd']) o[f][q] = s[f][j] + (s[f][k] - s[f][j]) * t;
    o.m[q] = s.m[j]; o.sk[q] = s.sk[j]; if (i) { const u = (a, b) => a === b ? a : a && b ? Math.max(a, b) : 0; o.e[q] = s.e[j] | s.e[k]; o.el[q] = u(s.el[j], s.el[k]); o.er[q] = u(s.er[j], s.er[k]); } else { o.e[q] = s.e[j]; o.el[q] = s.el[j]; o.er[q] = s.er[j]; }
  } return o;
}
