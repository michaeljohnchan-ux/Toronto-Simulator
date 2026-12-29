// Geometry kit for transit vehicles: one interleaved style per face (colour, roughness, metalness, emissive kind, door slide) so that every section of every
// vehicle type shares two materials and draws in one BatchedMesh. Section frame: origin on the rail / road at the section's middle, front = -Z, right = +X, metres.
import * as THREE from 'three';
/** emissive kinds read by material.js */
export const K = { NONE: 0, IN: 1, LAMP: 2, HEAD: 3, TAIL: 4, SIGN: 5, FABRIC: 6, MAP: 7, NEXT: 8, BLINKL: 9, BLINKR: 10, FLOOR: 11, WHITE: 12 };
const cc = new THREE.Color();
/** style: colour, roughness, metalness, kind, door (0 fixed, +-1 right side sliding to -z/+z, +-2 left side) */
export const S = (c, r = 0.6, m = 0, k = 0, d = 0) => { cc.set(c); return { c: [cc.r, cc.g, cc.b], r, m, k, d }; };
const lerp = (a, b, t) => a + (b - a) * t;

export class VB {
  constructor() { this.p = []; this.n = []; this.u = []; this.c = []; this.m = []; this.i = []; this.ox = this.oy = this.oz = 0; this.ry = 0; }
  v(x, y, z, nx, ny, nz, u, v, s) {
    if (this.ry) { const a = Math.cos(this.ry), b = Math.sin(this.ry), X = x * a + z * b, N = nx * a + nz * b; z = -x * b + z * a; nz = -nx * b + nz * a; x = X; nx = N; }
    this.p.push(x + this.ox, y + this.oy, z + this.oz); this.n.push(nx, ny, nz); this.u.push(u, v); this.c.push(...s.c); this.m.push(s.r, s.m, s.k, s.d); return this.p.length / 3 - 1;
  }
  at(x, y, z, ry, fn) { const o = [this.ox, this.oy, this.oz, this.ry]; this.ox = x; this.oy = y; this.oz = z; this.ry = ry; fn(this); [this.ox, this.oy, this.oz, this.ry] = o; return this; }
  /** a,b,c,d counter-clockwise from outside; normals optional (4x) */
  quad(a, b, c, d, s, ns, uv) {
    let n; if (!ns) { const ux = c[0] - a[0], uy = c[1] - a[1], uz = c[2] - a[2], vx = d[0] - b[0], vy = d[1] - b[1], vz = d[2] - b[2]; n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx]; const l = Math.hypot(...n) || 1; n = [n[0] / l, n[1] / l, n[2] / l]; ns = [n, n, n, n]; }
    const t = uv || [[0, 0], [1, 0], [1, 1], [0, 1]], q = [a, b, c, d].map((p, i) => this.v(p[0], p[1], p[2], ns[i][0], ns[i][1], ns[i][2], t[i][0], t[i][1], s)); this.i.push(q[0], q[1], q[2], q[0], q[2], q[3]); return this;
  }
  box(x, y, z, w, h, d, s, top = s) {
    const a = x - w / 2, b = x + w / 2, c = z - d / 2, e = z + d / 2, f = y + h;
    this.quad([a, y, e], [b, y, e], [b, f, e], [a, f, e], s).quad([b, y, c], [a, y, c], [a, f, c], [b, f, c], s).quad([b, y, e], [b, y, c], [b, f, c], [b, f, e], s).quad([a, y, c], [a, y, e], [a, f, e], [a, f, c], s);
    return this.quad([a, f, e], [b, f, e], [b, f, c], [a, f, c], top).quad([a, y, c], [b, y, c], [b, y, e], [a, y, e], s);
  }
  /** round bar between two points */
  bar(a, b, r, s, seg = 6) {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A).normalize(), e = Math.abs(d.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0), u = e.clone().cross(d).normalize(), w = d.clone().cross(u);
    for (let i = 0; i < seg; i++) { const q = [i, i + 1].map(k => { const t = k / seg * 6.2832; return u.clone().multiplyScalar(Math.cos(t)).addScaledVector(w, Math.sin(t)); }), P = (o, n) => [o.x + n.x * r, o.y + n.y * r, o.z + n.z * r], N = q.map(v => [v.x, v.y, v.z]); this.quad(P(A, q[0]), P(A, q[1]), P(B, q[1]), P(B, q[0]), s, [N[0], N[1], N[1], N[0]]); }
    return this;
  }
  /** disc facing -Z (dir=-1) or +Z, or a wheel (axis x) */
  disc(x, y, z, r, s, dir = -1, seg = 14) { for (let i = 0; i < seg; i += 2) { const P = k => { const t = k / seg * 6.2832 * -dir; return [x + Math.cos(t) * r * -dir * -1, y + Math.sin(t) * r, z]; }, n = [0, 0, dir], N = [n, n, n, n], a = P(i), b = P(i + 1), c = P(i + 2); const o = [x, y, z]; dir < 0 ? this.quad(o, c, b, a, s, N) : this.quad(o, a, b, c, s, N); const q = this.i.length; if (this._cw(q - 6, dir)) for (let t = q - 6; t < q; t += 3) [this.i[t], this.i[t + 1]] = [this.i[t + 1], this.i[t]]; } return this; }
  _cw(k, dir) { const p = this.p, a = this.i[k] * 3, b = this.i[k + 1] * 3, c = this.i[k + 2] * 3; return ((p[b] - p[a]) * (p[c + 1] - p[a + 1]) - (p[b + 1] - p[a + 1]) * (p[c] - p[a])) * dir < 0; }
  wheel(x, y, z, r, w, s, hub, seg = 16) {
    for (let i = 0; i < seg; i++) { const a = i / seg * 6.2832, b = (i + 1) / seg * 6.2832, A = [Math.cos(a), Math.sin(a)], B = [Math.cos(b), Math.sin(b)];
      this.quad([x - w / 2, y + A[1] * r, z + A[0] * r], [x + w / 2, y + A[1] * r, z + A[0] * r], [x + w / 2, y + B[1] * r, z + B[0] * r], [x - w / 2, y + B[1] * r, z + B[0] * r], s, [[0, A[1], A[0]], [0, A[1], A[0]], [0, B[1], B[0]], [0, B[1], B[0]]]);
      for (const e of [1, -1]) { const X = x + e * w / 2, P = (T, k) => [X, y + T[1] * r * k, z + T[0] * r * k], N = [e, 0, 0], n = [N, N, N, N], face = (k0, k1, st) => e < 0 ? this.quad(P(A, k0), P(B, k0), P(B, k1), P(A, k1), st, n) : this.quad(P(B, k0), P(A, k0), P(A, k1), P(B, k1), st, n);
        face(1, hub ? 0.6 : 0, s); if (hub) face(0.6, 0, hub); } }
    return this;
  }
  build() { const g = new THREE.BufferGeometry(); if (!this.i.length) this.quad([0, 0, 0], [0.001, 0, 0], [0.001, 0.001, 0], [0, 0.001, 0], S(0)); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.setAttribute('aMat', new THREE.Float32BufferAttribute(this.m, 4)); g.setIndex(this.p.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(this.i, 1) : new THREE.Uint16BufferAttribute(this.i, 1)); return g; }
}

const sorted = (a) => [...new Set(a.map(v => Math.round(v * 1e4) / 1e4))].sort((p, q) => p - q);
export const halfAt = (prof, y) => { for (let i = 1; i < prof.length; i++) if (y <= prof[i][0] + 1e-6) { const a = prof[i - 1], b = prof[i]; return lerp(a[1], b[1], b[0] === a[0] ? 1 : (y - a[0]) / (b[0] - a[0])); } return prof.at(-1)[1]; };
const slope = (prof, y) => { const h = 0.06, a = Math.max(prof[0][0], y - h), b = Math.min(prof.at(-1)[0], y + h), d = (halfAt(prof, b) - halfAt(prof, a)) / Math.max(b - a, 1e-4), l = Math.hypot(1, d); return [1 / l, -d / l]; };

/** Body section from a spec (see types.js):
 *  L, prof [[y,halfWidth]..(top,0)], floor, ceil, band(y,side)->style, win {y0,y1,len,gap,z0?,z1?} or list, winBand:style (pillars), doors {r:[[z0,z1]..], l:[..], y1, style}, front/back: nose spec {D,p,rake(y),style(t,y),bulk} | 'open' | 'flat',
 *  inner {wall, seat...}, extra(b, lod, glass) */
export function section(sp, lod) {
  const b = new VB(), G = new VB(), h = sp.L / 2, P = sp.prof, top = P.at(-1)[0], wins = (Array.isArray(sp.win) ? sp.win : [sp.win]).filter(Boolean), D = { r: sp.doors?.r || [], l: sp.doors?.l || [] }, dy1 = sp.doors?.y1 || 0, dy0 = sp.doors?.y0 ?? sp.floor;
  const zf = -h + (sp.front?.D || 0), zb = h - (sp.back?.D || 0), black = S('#0b0d0f', 0.16, 0.1), glassDark = S('#0a0f12', 0.06, 0.35);
  const detail = lod === 0, bandYs = sp.bands || [];
  const side = (sg, list) => {
    const W = []; for (const w of wins) { const a = w.z0 ?? zf + 0.25, e = w.z1 ?? zb - 0.25, blocks = list.map(d => [d[0] - 0.12, d[1] + 0.12]).sort((p, q) => p[0] - q[0]), seg = []; let c = a; if (w.y0 < dy1) for (const q of blocks) { if (q[0] > c + 0.5) seg.push([c, q[0]]); c = Math.max(c, q[1]); } if (e > c + 0.5) seg.push([c, e]);
      for (const [p, q] of seg) { const n = Math.max(1, Math.round((q - p + w.gap) / (w.len + w.gap))), l = (q - p + w.gap) / n - w.gap; for (let i = 0; i < n; i++) W.push([p + i * (l + w.gap), p + i * (l + w.gap) + l, w.y0, w.y1]); } }
    const zs = sorted([zf, zb, ...W.flatMap(w => [w[0], w[1]]), ...list.flat()]), ys = sorted([...P.map(p => p[0]), ...bandYs, ...wins.flatMap(w => [w.y0, w.y1]), ...(list.length ? [dy0, dy1] : [])]).filter(y => y <= top);
    for (let j = 0; j < ys.length - 1; j++) { const y0 = ys[j], y1 = ys[j + 1], ym = (y0 + y1) / 2, w0 = halfAt(P, y0), w1 = halfAt(P, y1), n0 = slope(P, y0), n1 = slope(P, y1); let run = null;
      const flush = (z1) => { if (!run) return; const [z0, st] = run, a = [sg * w0, y0, z0], e = [sg * w0, y0, z1], c = [sg * w1, y1, z1], d = [sg * w1, y1, z0], N0 = [sg * n0[0], n0[1], 0], N1 = [sg * n1[0], n1[1], 0]; sg > 0 ? b.quad(e, a, d, c, st, [N0, N0, N1, N1]) : b.quad(a, e, c, d, st, [N0, N0, N1, N1]); run = null; };
      for (let i = 0; i < zs.length - 1; i++) { const z0 = zs[i], z1 = zs[i + 1], zm = (z0 + z1) / 2; let st = null;
        if (list.some(d => zm > d[0] && zm < d[1]) && ym > dy0 && ym < dy1) st = null; else { const q = W.some(w => zm > w[0] && zm < w[1] && ym > w[2] && ym < w[3]); st = q ? (detail ? null : glassDark) : sp.band(ym, zm, sg); }
        if (run && run[1] !== st) flush(z0); if (!run && st) run = [z0, st]; } flush(zb); }
    if (detail) for (const [z0, z1, y0, y1] of W) { const a = halfAt(P, y0), c = halfAt(P, y1), g = S('#0c1412', 0.05, 0), o = 0.018, q = [[sg * (a - o), y0, z0], [sg * (a - o), y0, z1], [sg * (c - o), y1, z1], [sg * (c - o), y1, z0]]; sg > 0 ? G.quad(q[1], q[0], q[3], q[2], g) : G.quad(...q, g); }
    // doors: two leaves (or one) that slide along z
    for (const [z0, z1] of list) { const leaves = z1 - z0 > 1.05 ? [[z0, (z0 + z1) / 2, -1], [(z0 + z1) / 2, z1, 1]] : [[z0, z1, -1]], sd = sg > 0 ? 1 : 2, w = (y) => halfAt(P, y) + 0.012;
      for (const [a, e, dir] of leaves) { const fr = { ...(sp.doors.style || black), d: dir * sd }, gl = { ...S('#0c1412', 0.05), d: dir * sd }, m = 0.07, y2 = Math.max(dy0 + 0.25, sp.doors.glass ?? dy0 + 0.25), F = (za, zc, ya, yc, st, t = b) => { const q = [[sg * w(ya), ya, za], [sg * w(ya), ya, zc], [sg * w(yc), yc, zc], [sg * w(yc), yc, za]]; sg > 0 ? t.quad(q[1], q[0], q[3], q[2], st) : t.quad(...q, st); if (detail && t === b) { const r = q.map(v => [v[0] - sg * 0.035, v[1], v[2]]); sg > 0 ? t.quad(...r, st) : t.quad(r[1], r[0], r[3], r[2], st); } };
        F(a, e, dy0, y2, fr); F(a, e, dy1 - m, dy1, fr); F(a, a + m, y2, dy1 - m, fr); F(e - m, e, y2, dy1 - m, fr); if (detail) F(a + m, e - m, y2, dy1 - m, gl, G); else F(a + m, e - m, y2, dy1 - m, { ...glassDark, d: dir * sd }); } }
    if (detail && sp.inner) { // lining
      const o = 0.055, I = sp.inner, yi = ys.filter(y => y >= sp.floor && y <= sp.ceil); if (yi[0] !== sp.floor) yi.unshift(sp.floor); if (yi.at(-1) !== sp.ceil) yi.push(sp.ceil);
      for (let j = 0; j < yi.length - 1; j++) { const y0 = yi[j], y1 = yi[j + 1], ym = (y0 + y1) / 2, w0 = halfAt(P, y0) - o, w1 = halfAt(P, y1) - o; for (let i = 0; i < zs.length - 1; i++) { const z0 = zs[i], z1 = zs[i + 1], zm = (z0 + z1) / 2; if (list.some(d => zm > d[0] && zm < d[1]) && ym < dy1) continue; if (W.some(w => zm > w[0] && zm < w[1] && ym > w[2] && ym < w[3])) continue; const st = I.wall(ym), q = [[sg * w0, y0, z0], [sg * w0, y0, z1], [sg * w1, y1, z1], [sg * w1, y1, z0]]; sg > 0 ? b.quad(...q, st) : b.quad(q[1], q[0], q[3], q[2], st); } }
      for (const [z0, z1] of list) { const x = sg * (halfAt(P, dy1) - 0.09), a = [x, dy1 + 0.03, z0 - 0.1], q = [a, [x, dy1 + 0.03, z1 + 0.1], [x - sg * 0.05, dy1 + 0.27, z1 + 0.1], [x - sg * 0.05, dy1 + 0.27, z0 - 0.1]], st = S('#ffffff', 0.4, 0, K.MAP); sg > 0 ? b.quad(...q, st) : b.quad(q[1], q[0], q[3], q[2], st); }
      for (const [z0, z1, y0, y1] of W) { const a = halfAt(P, y0), st = I.wall(y0); sg > 0 ? b.quad([a - o, y0, z0], [a - o, y0, z1], [a, y0, z1], [a, y0, z0], st) : b.quad([-a, y0, z0], [-a, y0, z1], [-a + o, y0, z1], [-a + o, y0, z0], st); }
    }
  };
  side(1, D.r); side(-1, D.l);
  // roof is part of the profile (halfWidth -> 0). Underside:
  const y0 = P[0][0], w0 = P[0][1]; b.quad([-w0, y0, zf], [w0, y0, zf], [w0, y0, zb], [-w0, y0, zb], S('#101214', 0.9));
  // ends
  for (const [nose, zE, dir] of [[sp.front, zf, -1], [sp.back, zb, 1]]) {
    if (nose && nose.D != null) noseMesh(b, G, P, nose, zE, dir, bandYs, detail);
    else if (nose === 'bellows') { const st = S('#17191b', 0.95), n = detail ? 5 : 1, e = sp.bell || 0.3; for (let r = 0; r < n; r++) { const z0 = zE + dir * e * r / n, z1 = zE + dir * e * (r + 1) / n, k0 = r % 2 ? 0.93 : 0.985, k1 = r % 2 ? 0.985 : 0.93, py = [P[0][0] + 0.15, sp.ceil + 0.05, sp.ceil + 0.35]; for (const sg of [1, -1]) for (let j = 0; j < 2; j++) { const wa = halfAt(P, py[j]) * k0 * (j ? 0.95 : 1), wb = halfAt(P, py[j]) * k1, xt = j ? 0 : 1, q = [[sg * wa, py[j], z0], [sg * wb, py[j], z1], [sg * wb * xt, py[j + 1], z1], [sg * wa * xt, py[j + 1], z0]]; const o = (sg > 0) === (dir > 0) ? [q[1], q[0], q[3], q[2]] : q; b.quad(...o, st); if (detail) { const u = o.map(v => [v[0] * 0.95, v[1], v[2]]); b.quad(u[1], u[0], u[3], u[2], S('#3a3d40', 0.9, 0, K.IN)); } } if (detail) { const w = halfAt(P, 0.6) * 0.95, q = [[-w, sp.floor, z0], [w, sp.floor, z0], [w, sp.floor, z1], [-w, sp.floor, z1]], f = S('#4b4e50', 0.8, 0, K.IN); dir < 0 ? b.quad(q[0], q[1], q[2], q[3], f) : b.quad(q[3], q[2], q[1], q[0], f); } } 
      if (!detail) endCap(b, P, zE, dir, S('#121416', 0.9)); else ringCap(b, P, sp, zE, dir, S('#15171a', 0.9)); }
    else if (nose === 'gang') { endCap(b, P, zE, dir, sp.band(P[0][0] + 1.4, zE, 1)); b.box(0, sp.floor - 0.05, zE + dir * 0.1, 1.0, 2.1, 0.22, S('#15171a', 0.95)); b.box(0, 0.75, zE + dir * 0.25, 0.25, 0.25, 0.5, S('#222528', 0.7, 0.6)); }
    else endCap(b, P, zE, dir, sp.band(P[0][0] + 1.2, zE, 1));
  }
  if (detail && sp.inner) { // floor, ceiling, lights
    const I = sp.inner, w = halfAt(P, sp.floor + 0.3) - 0.05, wc = halfAt(P, sp.ceil) - 0.05, za = zf + (sp.front?.bulk || 0), zc = zb - (sp.back?.bulk || 0), fl = I.floor || S('#5a5d60', 0.75, 0, K.FLOOR); b.quad([-w, sp.floor, zc], [w, sp.floor, zc], [w, sp.floor, za], [-w, sp.floor, za], fl, null, [[0, zc], [w * 2, zc], [w * 2, za], [0, za]]); b.quad([-wc, sp.ceil, za], [wc, sp.ceil, za], [wc, sp.ceil, zc], [-wc, sp.ceil, zc], S('#e4e5e3', 0.7, 0, K.IN));
    const lx = I.lamp ?? 0.55, lp = S('#fff6e6', 0.5, 0, K.LAMP); for (const x of lx ? [-lx, lx] : [0]) for (let z = za + 0.3; z < zc - 0.3; z += 1.5) b.quad([x - 0.07, sp.ceil - 0.012, z], [x + 0.07, sp.ceil - 0.012, z], [x + 0.07, sp.ceil - 0.012, Math.min(z + 1.38, zc - 0.1)], [x - 0.07, sp.ceil - 0.012, Math.min(z + 1.38, zc - 0.1)], lp);
    for (const [e, z, dir] of [[sp.front, za, 1], [sp.back, zc, -1]]) if (e?.bulk) { const ww = halfAt(P, 1.4) - 0.05, st = I.wall(0.6), gl = S('#14181a', 0.1, 0.2), A = (x0, x1, y0, y1, s) => dir > 0 ? b.quad([x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z], s) : b.quad([x1, y0, z], [x0, y0, z], [x0, y1, z], [x1, y1, z], s); A(-ww, ww, sp.floor, sp.floor + 0.95, st); A(-ww, ww, sp.floor + 0.95, sp.floor + 1.95, gl); A(-ww, ww, sp.floor + 1.95, sp.ceil, st); const y = sp.floor + 2.0, k = S('#ffffff', 0.4, 0, K.NEXT); A(-0.55, 0.55, y, Math.min(y + 0.16, sp.ceil), k); const n = b.p.length / 3 - 4; for (let q = 0; q < 4; q++) b.p[(n + q) * 3 + 2] += dir * 0.02; }
  }
  sp.extra?.(b, lod, G); if (detail) sp.seats = b.seats || [];      // [x, floor, z, ry] each, for passengers
  return { solid: b.build(), glass: detail ? G.build() : null, tris: b.i.length / 3 };
}
const outline = (P) => P.map(p => [p[1], p[0]]);
function endCap(b, P, z, dir, st) { const o = outline(P); for (let i = 0; i < o.length - 1; i++) { const a = [-o[i][0], o[i][1], z], c = [o[i][0], o[i][1], z], d = [o[i + 1][0], o[i + 1][1], z], e = [-o[i + 1][0], o[i + 1][1], z]; dir > 0 ? b.quad(a, c, d, e, st) : b.quad(c, a, e, d, st); } }
function ringCap(b, P, sp, z, dir, st) { const w = halfAt(P, sp.floor + 0.6) * 0.92, o = outline(P); for (let i = 0; i < o.length - 1; i++) for (const sg of [1, -1]) { const y0 = o[i][1], y1 = o[i + 1][1], ins = y0 >= sp.floor - 0.2 && y1 <= sp.ceil + 0.1, k = ins ? w : 0, q = [[sg * Math.min(k, o[i][0]), y0, z], [sg * o[i][0], y0, z], [sg * o[i + 1][0], y1, z], [sg * Math.min(k, o[i + 1][0]), y1, z]]; (sg > 0) === (dir > 0) ? b.quad(...q, st) : b.quad(q[1], q[0], q[3], q[2], st); } }
/** rounded nose: plan curve |t|^p, windscreen rake(y) metres. style(t,y) -> style, glass handled as dark mirror */
function noseMesh(b, G, P, N, zE, dir, bandYs, detail) {
  const top = P.at(-1)[0], D = N.D, pw = N.p || 2.6, rk = N.rake || (() => 0), nt = detail ? 22 : 10, ys = sorted([...P.map(q => q[0]), ...bandYs, ...(N.ys || [])]).flatMap((y, i, a) => { if (i === a.length - 1) return [y]; const n = Math.ceil((a[i + 1] - y) / (detail ? 0.2 : 0.5)); return Array.from({ length: n }, (_, k) => y + (a[i + 1] - y) * k / n); }).filter(y => y <= top + 1e-6);
  const F = (t, y) => { const w = halfAt(P, y), k = Math.pow(Math.max(0, 1 - Math.pow(Math.abs(t), pw)), 1 / 2.1), d = Math.max(0, D - rk(y)); return [w * t, y, zE + dir * d * k]; };
  const T = Array.from({ length: nt + 1 }, (_, i) => Math.sin((i / nt * 2 - 1) * Math.PI / 2)), Q = ys.map(y => T.map(t => F(t, y))), nr = ys.map((_, j) => T.map((_, i) => { const a = Q[Math.max(0, j - 1)][i], c = Q[Math.min(ys.length - 1, j + 1)][i], d = Q[j][Math.max(0, i - 1)], e = Q[j][Math.min(nt, i + 1)], u = [e[0] - d[0], e[1] - d[1], e[2] - d[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = (Math.hypot(...n) || 1) * dir; return [n[0] / l, n[1] / l, n[2] / l]; }));
  for (let j = 0; j < ys.length - 1; j++) for (let i = 0; i < nt; i++) { const st = N.style((T[i] + T[i + 1]) / 2, (ys[j] + ys[j + 1]) / 2), q = [[j, i], [j, i + 1], [j + 1, i + 1], [j + 1, i]], o = dir > 0 ? q : [q[1], q[0], q[3], q[2]]; b.quad(...o.map(k => Q[k[0]][k[1]]), st, o.map(k => nr[k[0]][k[1]])); }
  for (const l of N.lamps || []) for (const sg of [1, -1]) { const q = F(l.t, l.y); b.disc(sg * q[0], l.y, q[2] + dir * (l.out ?? 0.02), l.r, S(l.c || '#ffffff', 0.15, 0.1, l.k), dir); }
  if (N.sign) { const { y0, y1, w, out = 0.03 } = N.sign, z = F(0, (y0 + y1) / 2)[2] + dir * out, z2 = F(0, y1)[2] + dir * out, z1 = F(0, y0)[2] + dir * out, st = S('#ffffff', 0.3, 0, K.SIGN), a = [-w / 2, y0, z1], c = [w / 2, y0, z1], d = [w / 2, y1, z2], e = [-w / 2, y1, z2]; dir > 0 ? b.quad(a, c, d, e, st) : b.quad(c, a, e, d, st); }
}
/** seat for one: x,z = centre of the cushion, ry = facing (0 = faces -Z / forward) */
export function seat(b, x, y, z, ry, st, frame) { (b.seats ||= []).push([x, y, z, ry]); b.at(x, y, z, ry, () => { b.box(0, 0.40, 0, 0.44, 0.07, 0.42, st); b.box(0, 0.47, 0.21, 0.44, 0.52, 0.06, st, frame); b.box(0, 0.99, 0.21, 0.36, 0.09, 0.05, frame); b.box(0, 0.05, 0.05, 0.1, 0.35, 0.3, frame); }); }
