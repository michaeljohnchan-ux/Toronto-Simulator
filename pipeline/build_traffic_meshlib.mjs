// Geometry toolkit for build_traffic_vehicles.mjs: implicit surfaces -> surface nets -> exact projection -> field splits -> AO -> LODs -> binary.
import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import fs from 'fs'; import path from 'path'; import zlib from 'zlib';
const { MeshoptSimplifier } = await import(process.env.MESHOPT || 'meshoptimizer'); await MeshoptSimplifier.ready;

export const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v, lerp = (a, b, t) => a + (b - a) * t;
export const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
/** rounded max / min (true circular fillet of radius r between two distance-like fields) */
export const smax = (a, b, r) => { const u = a + r, v = b + r; return u > 0 && v > 0 ? Math.hypot(u, v) - r : a > b ? a : b; };
export const smin = (a, b, r) => -smax(-a, -b, r);
export const bump = (x, c, w) => { const t = (x - c) / w; return Math.exp(-t * t); };

/** smooth curve through control points: monotone cubic, then gaussian-smoothed on a table so highlights have no kinks */
export function curve(pts, sigma = 0.03, N = 640) {
  if (typeof pts === 'number') { const k = pts; return () => k; }
  const n = pts.length, X = pts.map(p => p[0]), Y = pts.map(p => p[1]), d = [], m = new Array(n).fill(0);
  for (let i = 0; i < n - 1; i++) d.push((Y[i + 1] - Y[i]) / (X[i + 1] - X[i]));
  m[0] = d[0]; m[n - 1] = d[n - 2]; for (let i = 1; i < n - 1; i++) { if (d[i - 1] * d[i] <= 0) m[i] = 0; else { const h0 = X[i] - X[i - 1], h1 = X[i + 1] - X[i], w1 = 2 * h1 + h0, w2 = h1 + 2 * h0; m[i] = (w1 + w2) / (w1 / d[i - 1] + w2 / d[i]); } }
  const pc = (x) => { if (x <= X[0]) return Y[0] + (x - X[0]) * m[0]; if (x >= X[n - 1]) return Y[n - 1] + (x - X[n - 1]) * m[n - 1]; let i = 0; while (x > X[i + 1]) i++; const h = X[i + 1] - X[i], t = (x - X[i]) / h, t2 = t * t, t3 = t2 * t; return (2 * t3 - 3 * t2 + 1) * Y[i] + (t3 - 2 * t2 + t) * h * m[i] + (-2 * t3 + 3 * t2) * Y[i + 1] + (t3 - t2) * h * m[i + 1]; };
  const pad = Math.max(sigma * 4, 0.02), a = X[0] - pad, b = X[n - 1] + pad, dx = (b - a) / (N - 1), raw = Array.from({ length: N }, (_, i) => pc(a + i * dx)), T = new Float64Array(N), r = Math.ceil(sigma * 3 / dx);
  for (let i = 0; i < N; i++) { let s = 0, w = 0; for (let k = -r; k <= r; k++) { const g = r ? Math.exp(-0.5 * (k * dx / sigma) ** 2) : 1; s += g * (raw[clamp(i + k, 0, N - 1)] + (i + k < 0 ? (i + k) * dx * m[0] : i + k > N - 1 ? (i + k - N + 1) * dx * m[n - 1] : 0)); w += g; } T[i] = s / w; }
  return (x) => { let f = (x - a) / dx; if (f < 1) return T[1] + (f - 1) * (T[1] - T[0]); if (f > N - 2.001) return T[N - 2] + (f - N + 2) * (T[N - 1] - T[N - 2]); const i = f | 0, t = f - i, p0 = T[i - 1], p1 = T[i], p2 = T[i + 1], p3 = T[i + 2] ?? T[i + 1]; return p1 + 0.5 * t * (p2 - p0 + t * (2 * p0 - 5 * p1 + 4 * p2 - p3 + t * (3 * (p1 - p2) + p3 - p0))); };
}
export const grad = (f, p, e = 0.004) => { const [x, y, z] = p, a = f(x + e, y, z) - f(x - e, y, z), b = f(x, y + e, z) - f(x, y - e, z), c = f(x, y, z + e) - f(x, y, z - e); return [a / (2 * e), b / (2 * e), c / (2 * e)]; };
export const normal = (f, p, e) => { const g = grad(f, p, e), l = Math.hypot(...g) || 1; return [g[0] / l, g[1] / l, g[2] / l]; };
/** move p onto f = 0 along the gradient */
export function project(f, p, it = 4) { for (let i = 0; i < it; i++) { const v = f(p[0], p[1], p[2]); if (Math.abs(v) < 2e-5) break; const g = grad(f, p, 0.003), q = g[0] * g[0] + g[1] * g[1] + g[2] * g[2]; if (q < 1e-6) break; const k = clamp(v / q, -0.03, 0.03); p[0] -= g[0] * k; p[1] -= g[1] * k; p[2] -= g[2] * k; } return p; }
/** first hit of f = 0 marching from o along d (unit) */
export function march(f, o, d, max = 3) { let t = 0, pt = 0; const at = (t) => f(o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t); let v = at(0); for (let i = 0; i < 400 && t < max; i++) { if (v <= 0) { let a = pt, b = t; for (let k = 0; k < 24; k++) { const m = (a + b) / 2; if (at(m) > 0) a = m; else b = m; } t = b; return [o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t]; } pt = t; t += clamp(v * 0.5, 0.002, 0.05); v = at(t); } return null; }

/** triangle soup with shared vertices: P [x,y,z..], N, T [a,b,c..], L label per triangle */
export class Shell {
  constructor() { this.P = []; this.N = []; this.T = []; this.L = []; }
  /** surface nets of f over box [min],[max] with cell h, vertices projected exactly on the surface */
  static fromField(f, min, max, h, label = 'paint') {
    const n = [0, 1, 2].map(i => Math.ceil((max[i] - min[i]) / h) + 1), [nx, ny, nz] = n, V = new Float32Array(nx * ny * nz), id = (i, j, k) => (k * ny + j) * nx + i, s = new Shell();
    // coarse pass to skip empty blocks
    const B = 4, far = h * B * 2.2; for (let k = 0; k < nz; k += B) for (let j = 0; j < ny; j += B) for (let i = 0; i < nx; i += B) {
      const c = f(min[0] + (i + B / 2) * h, min[1] + (j + B / 2) * h, min[2] + (k + B / 2) * h), skip = Math.abs(c) > far;
      for (let c2 = k; c2 < Math.min(nz, k + B); c2++) for (let b = j; b < Math.min(ny, j + B); b++) for (let a = i; a < Math.min(nx, i + B); a++) V[id(a, b, c2)] = skip ? c : f(min[0] + a * h, min[1] + b * h, min[2] + c2 * h);
    }
    const vid = new Map(), E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
    for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
      const c = []; let m = 0; for (let q = 0; q < 8; q++) { const v = V[id(i + (q & 1), j + (q >> 1 & 1), k + (q >> 2))]; c.push(v); if (v < 0) m |= 1 << q; } if (m === 0 || m === 255) continue;
      let x = 0, y = 0, z = 0, w = 0; for (const [a, b] of E) if ((c[a] < 0) !== (c[b] < 0)) { const t = c[a] / (c[a] - c[b]); x += lerp(a & 1, b & 1, t); y += lerp(a >> 1 & 1, b >> 1 & 1, t); z += lerp(a >> 2, b >> 2, t); w++; }
      const p = project(f, [min[0] + (i + x / w) * h, min[1] + (j + y / w) * h, min[2] + (k + z / w) * h]); vid.set(id(i, j, k), s.vert(p, normal(f, p)));
    }
    const quad = (a, b, c, d, flip) => { const q = [a, b, c, d].map(v => vid.get(v)); if (q.some(v => v === undefined)) return; const D = (a, b) => (s.P[a * 3] - s.P[b * 3]) ** 2 + (s.P[a * 3 + 1] - s.P[b * 3 + 1]) ** 2 + (s.P[a * 3 + 2] - s.P[b * 3 + 2]) ** 2; const [A, B2, C, E2] = flip ? [q[0], q[3], q[2], q[1]] : q; if (D(A, C) < D(B2, E2)) s.tri(A, B2, C, label).tri(A, C, E2, label); else s.tri(A, B2, E2, label).tri(B2, C, E2, label); };
    for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) { const v = V[id(i, j, k)] < 0;
      if (v !== V[id(i + 1, j, k)] < 0) quad(id(i, j - 1, k - 1), id(i, j, k - 1), id(i, j, k), id(i, j - 1, k), !v);
      if (v !== V[id(i, j + 1, k)] < 0) quad(id(i - 1, j, k - 1), id(i - 1, j, k), id(i, j, k), id(i, j, k - 1), !v);
      if (v !== V[id(i, j, k + 1)] < 0) quad(id(i - 1, j - 1, k), id(i, j - 1, k), id(i, j, k), id(i - 1, j, k), !v); }
    return s;
  }
  vert(p, n) { this.P.push(p[0], p[1], p[2]); this.N.push(n[0], n[1], n[2]); return this.P.length / 3 - 1; }
  tri(a, b, c, l) { this.T.push(a, b, c); this.L.push(l); return this; }
  p(i) { return [this.P[i * 3], this.P[i * 3 + 1], this.P[i * 3 + 2]]; } n(i) { return [this.N[i * 3], this.N[i * 3 + 1], this.N[i * 3 + 2]]; }
  /** cut triangles whose label is in `from` along field(x,y,z,n)=0; the inside (<0) gets label `to` ('' deletes). f re-projects new vertices on the surface */
  split(from, to, field, f) {
    const F = Array.isArray(from) ? from : [from], cache = new Float64Array(this.P.length / 3).fill(NaN), val = (i) => { if (!(cache[i] === cache[i])) { let v = field(this.P[i * 3], this.P[i * 3 + 1], this.P[i * 3 + 2], this.n(i)); if (Math.abs(v) < 1e-4) v = 1e-4; cache[i] = v; } return cache[i]; };
    const edge = new Map(), extra = [], T = [], L = [], add = (a, b, c, l) => { if (l !== '') { T.push(a, b, c); L.push(l); } };
    const cut = (a, b) => { const k = a < b ? a * 1e7 + b : b * 1e7 + a; if (edge.has(k)) return edge.get(k); if (a > b) [a, b] = [b, a]; const A = this.p(a), B = this.p(b), na = this.n(a), nb = this.n(b); let lo = 0, hi = 1; const sa = val(a) < 0, at = (t) => { const p = [lerp(A[0], B[0], t), lerp(A[1], B[1], t), lerp(A[2], B[2], t)]; return f ? project(f, p, 2) : p; }, nn = (t) => { const n = [lerp(na[0], nb[0], t), lerp(na[1], nb[1], t), lerp(na[2], nb[2], t)], l = Math.hypot(...n) || 1; return [n[0] / l, n[1] / l, n[2] / l]; };
      for (let i = 0; i < 12; i++) { const m = (lo + hi) / 2, p = at(m), v = field(p[0], p[1], p[2], nn(m)); if ((v < 0) === sa) lo = m; else hi = m; } const t = clamp((lo + hi) / 2, 0.02, 0.98), p = at(t), id = this.vert(p, f ? normal(f, p) : nn(t)); edge.set(k, id); return id; };
    for (let i = 0; i < this.L.length; i++) { const l = this.L[i], [a, b, c] = [this.T[i * 3], this.T[i * 3 + 1], this.T[i * 3 + 2]]; if (!F.includes(l)) { add(a, b, c, l); continue; }
      const q = [a, b, c], s = q.map(v => val(v) < 0), k = s[0] + s[1] + s[2]; if (k === 0) { add(a, b, c, l); continue; } if (k === 3) { add(a, b, c, to); continue; }
      const odd = k === 1 ? s.indexOf(true) : s.indexOf(false), o = q[odd], u = q[(odd + 1) % 3], v = q[(odd + 2) % 3], x = cut(o, u), y = cut(o, v), lo = k === 1 ? to : l, lr = k === 1 ? l : to; add(o, x, y, lo); add(x, u, v, lr); add(x, v, y, lr); }
    this.T = T; this.L = L; void extra; return this;
  }
  /** sub-shell with the given label(s) */
  pick(labels) { const F = Array.isArray(labels) ? labels : [labels], s = new Shell(), m = new Map(); for (let i = 0; i < this.L.length; i++) if (F.includes(this.L[i])) { const q = [0, 1, 2].map(k => { const v = this.T[i * 3 + k]; if (!m.has(v)) m.set(v, s.vert(this.p(v), this.n(v))); return m.get(v); }); s.tri(...q, this.L[i]); } return s; }
  remove(labels) { const F = Array.isArray(labels) ? labels : [labels], T = [], L = []; for (let i = 0; i < this.L.length; i++) if (!F.includes(this.L[i])) { T.push(this.T[i * 3], this.T[i * 3 + 1], this.T[i * 3 + 2]); L.push(this.L[i]); } this.T = T; this.L = L; return this; }
  relabel(a, b) { this.L = this.L.map(l => l === a ? b : l); return this; }
  flip() { for (let i = 0; i < this.T.length; i += 3) [this.T[i + 1], this.T[i + 2]] = [this.T[i + 2], this.T[i + 1]]; this.N = this.N.map(v => -v); return this; }
  move(fn) { for (let i = 0; i < this.P.length / 3; i++) { const q = fn(this.p(i), this.n(i)); this.P[i * 3] = q[0]; this.P[i * 3 + 1] = q[1]; this.P[i * 3 + 2] = q[2]; } return this; }
  clone() { const s = new Shell(); s.P = this.P.slice(); s.N = this.N.slice(); s.T = this.T.slice(); s.L = this.L.slice(); return s; }
  /** wall strip from every open boundary edge to the same edge displaced by fn(p,n); returns new Shell */
  walls(fn, label) { const e = new Map(), s = new Shell(); for (let i = 0; i < this.T.length; i += 3) for (let k = 0; k < 3; k++) { const a = this.T[i + k], b = this.T[i + (k + 1) % 3], r = b * 1e7 + a; if (e.has(r)) e.delete(r); else e.set(a * 1e7 + b, [a, b]); }
    for (const [a, b] of e.values()) { const A = this.p(a), B = this.p(b), C = fn(B, this.n(b)), D = fn(A, this.n(a)), u = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], v = [D[0] - A[0], D[1] - A[1], D[2] - A[2]], n = [v[1] * u[2] - v[2] * u[1], v[2] * u[0] - v[0] * u[2], v[0] * u[1] - v[1] * u[0]], l = Math.hypot(...n) || 1, m = [n[0] / l, n[1] / l, n[2] / l]; const q = [s.vert(A, m), s.vert(B, m), s.vert(C, m), s.vert(D, m)]; s.tri(q[0], q[3], q[2], label).tri(q[0], q[2], q[1], label); } return s; }
}

/** final accumulating mesh. mat = {c:[r,g,b] 0..255 sRGB, r rough, m metal, p 0|1|2 paint slot, cc clearcoat, e emissive kind, w wheel 1..4, f flags, uv?} */
export class Mesh {
  constructor() { this.p = []; this.n = []; this.u = []; this.c = []; this.m = []; this.x = []; this.i = []; this.ao = []; this.noAO = []; }
  get count() { return this.p.length / 3; } get tris() { return this.i.length / 3; }
  v(p, n, M, uv) { this.p.push(p[0], p[1], p[2]); this.n.push(n[0], n[1], n[2]); this.u.push(uv ? uv[0] : 0, uv ? uv[1] : 0); const c = M.c || [128, 128, 128]; this.c.push(c[0], c[1], c[2]); this.m.push(Math.round((M.r ?? 0.6) * 255), Math.round((M.m ?? 0) * 255), Math.round((M.cc ?? 0) * 255), Math.round((M.a ?? 1) * 255)); this.x.push(M.w || 0, M.e || 0, M.f || 0, M.p || 0); this.noAO.push(M.noao ? 1 : 0); return this.count - 1; }
  shell(s, mats, opt = {}) { const map = new Map(); for (let i = 0; i < s.L.length; i++) { const l = s.L[i], M = typeof mats === 'function' ? mats(l) : mats[l] || mats; if (!M) continue; for (let k = 0; k < 3; k++) { const v = s.T[i * 3 + k], key = l + '|' + v; if (!map.has(key)) { const p = s.p(v), n = s.n(v); map.set(key, this.v(opt.off ? [p[0] + n[0] * opt.off, p[1] + n[1] * opt.off, p[2] + n[2] * opt.off] : p, n, M, opt.uv ? opt.uv(p, n) : null)); } this.i.push(map.get(key)); } } return this; }
  geo(g, M, mtx) { if (mtx) { g = g.clone(); g.applyMatrix4(mtx); } const P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv, b = this.count; for (let i = 0; i < P.count; i++) this.v([P.getX(i), P.getY(i), P.getZ(i)], [N.getX(i), N.getY(i), N.getZ(i)], M, U && [U.getX(i), U.getY(i)]); const flip = mtx && mtx.determinant() < 0; const I = g.index ? g.index.array : [...Array(P.count).keys()]; for (let i = 0; i < I.length; i += 3) flip ? this.i.push(b + I[i], b + I[i + 2], b + I[i + 1]) : this.i.push(b + I[i], b + I[i + 1], b + I[i + 2]); return this; }
  quad(a, b, c, d, M, uv = [[0, 0], [1, 0], [1, 1], [0, 1]]) { const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [d[0] - a[0], d[1] - a[1], d[2] - a[2]], n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...n) || 1, m = [n[0] / l, n[1] / l, n[2] / l], q = [a, b, c, d].map((p, i) => this.v(p, m, M, uv[i])); this.i.push(q[0], q[1], q[2], q[0], q[2], q[3]); return this; }
  /** rounded box, centre (x,y,z), size (w,h,d), edge radius r */
  rbox(M, x, y, z, w, h, d, r = 0.02, seg = 2, rot) { const g = roundedBox(w, h, d, r, seg), m = new THREE.Matrix4(); if (rot) m.makeRotationFromEuler(new THREE.Euler(...rot)); m.setPosition(x, y, z); return this.geo(g, M, m); }
  cyl(M, a, b, r0, r1 = r0, seg = 16, cap = true) { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), L = A.distanceTo(B), g = new THREE.CylinderGeometry(r1, r0, L, seg, 1, !cap), q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize()); return this.geo(g, M, new THREE.Matrix4().compose(A.clone().add(B).multiplyScalar(0.5), q, new THREE.Vector3(1, 1, 1))); }
  /** round tube through points */
  tube(M, pts, r, seg = 6, div = 0) { const c = new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p)), false, 'centripetal'); return this.geo(new THREE.TubeGeometry(c, div || pts.length * 3, r, seg, false), M); }
  /** flat ribbon lying on a surface: pts [{p,n}], width, lift */
  ribbon(M, pts, w, lift = 0.0015) { if (pts.length < 2) return this; const id = []; for (let i = 0; i < pts.length; i++) { const a = pts[Math.max(0, i - 1)].p, b = pts[Math.min(pts.length - 1, i + 1)].p, t = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], n = pts[i].n, p = pts[i].p; let s = [n[1] * t[2] - n[2] * t[1], n[2] * t[0] - n[0] * t[2], n[0] * t[1] - n[1] * t[0]]; const l = Math.hypot(...s) || 1; s = s.map(v => v / l * w / 2); id.push(this.v([p[0] + s[0] + n[0] * lift, p[1] + s[1] + n[1] * lift, p[2] + s[2] + n[2] * lift], n, M), this.v([p[0] - s[0] + n[0] * lift, p[1] - s[1] + n[1] * lift, p[2] - s[2] + n[2] * lift], n, M)); }
    for (let i = 0; i < pts.length - 1; i++) { const a = id[i * 2], b = id[i * 2 + 1], c = id[i * 2 + 2], d = id[i * 2 + 3]; this.i.push(a, c, b, b, c, d); } return this; }
  /** append another mesh, optionally mirrored in x (with a wheel / emissive remap) or transformed */
  add(o, { mirror = false, mtx = null, map = null } = {}) { const b = this.count, s = mirror ? -1 : 1, v = new THREE.Vector3(), nm = mtx && new THREE.Matrix3().getNormalMatrix(mtx);
    for (let i = 0; i < o.count; i++) { let p = [o.p[i * 3] * s, o.p[i * 3 + 1], o.p[i * 3 + 2]], n = [o.n[i * 3] * s, o.n[i * 3 + 1], o.n[i * 3 + 2]]; if (mtx) { p = v.set(...p).applyMatrix4(mtx).toArray(); n = v.set(...n).applyMatrix3(nm).normalize().toArray(); } this.p.push(...p); this.n.push(...n); this.u.push(o.u[i * 2], o.u[i * 2 + 1]); this.c.push(o.c[i * 3], o.c[i * 3 + 1], o.c[i * 3 + 2]); for (let k = 0; k < 4; k++) this.m.push(o.m[i * 4 + k]); const x = o.x.slice(i * 4, i * 4 + 4); if (map) map(x); this.x.push(...x); this.noAO.push(o.noAO[i]); if (o.ao.length) this.ao.push(o.ao[i]); }
    for (let i = 0; i < o.i.length; i += 3) mirror ? this.i.push(b + o.i[i], b + o.i[i + 2], b + o.i[i + 1]) : this.i.push(b + o.i[i], b + o.i[i + 1], b + o.i[i + 2]); return this; }
  geometry() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.p), 3)); g.setIndex(new THREE.BufferAttribute(new Uint32Array(this.i), 1)); return g; }
  /** remove unused vertices, reorder for locality */
  compact() { const m = new Map(), o = new Mesh(); o.i = this.i.map(v => { if (!m.has(v)) { m.set(v, m.size); for (const [k, s] of [['p', 3], ['n', 3], ['u', 2], ['c', 3], ['m', 4], ['x', 4], ['ao', 1], ['noAO', 1]]) for (let q = 0; q < s; q++) if (this[k].length) o[k].push(this[k][v * s + q]); } return m.get(v); }); return o; }
  /** meshopt edge-collapse to ~ target triangles, keeping zone seams */
  simplify(target, err = 0.01, wN = 0.25, sloppy = false) {
    // weld positions so that zones stay connected
    const key = new Map(), I = new Uint32Array(this.i), N = this.count, P = new Float32Array(this.p), A = new Float32Array(N * 7); for (let i = 0; i < N; i++) { A[i * 7] = this.n[i * 3]; A[i * 7 + 1] = this.n[i * 3 + 1]; A[i * 7 + 2] = this.n[i * 3 + 2]; for (let k = 0; k < 3; k++) A[i * 7 + 3 + k] = this.c[i * 3 + k] / 255; A[i * 7 + 6] = this.x[i * 4 + 1]; } void key;
    const [r, e] = sloppy ? MeshoptSimplifier.simplifySloppy(I, P, 3, null, target * 3, err) : MeshoptSimplifier.simplifyWithAttributes(I, P, 3, A, 7, [wN, wN, wN, 0.05, 0.05, 0.05, 0.05], null, target * 3, err, ['Prune']); this.i = [...r]; this.err = e; return this.compact(); }
}
export function roundedBox(w, h, d, r, seg = 2) {
  r = Math.min(r, w / 2 - 1e-4, h / 2 - 1e-4, d / 2 - 1e-4); if (r <= 0.0005 || seg === 0) return new THREE.BoxGeometry(w, h, d); const n = seg * 2 + 1, g = new THREE.BoxGeometry(1, 1, 1, n, n, n), p = g.attributes.position, N = g.attributes.normal, H = [w / 2 - r, h / 2 - r, d / 2 - r], v = [0, 0, 0];
  for (let i = 0; i < p.count; i++) { const q = [p.getX(i), p.getY(i), p.getZ(i)], c = [0, 0, 0]; for (let k = 0; k < 3; k++) { const s = Math.round((q[k] + 0.5) * n); c[k] = s <= seg ? -H[k] : H[k]; const t = s <= seg ? -(1 - s / seg) : (s - seg - 1) / seg; v[k] = t; } const l = Math.hypot(Math.tan(v[0] * Math.PI / 4), Math.tan(v[1] * Math.PI / 4), Math.tan(v[2] * Math.PI / 4)) || 1, m = v.map(t => Math.tan(t * Math.PI / 4) / l); p.setXYZ(i, c[0] + m[0] * r, c[1] + m[1] * r, c[2] + m[2] * r); N.setXYZ(i, ...m); }
  return g;
}
/** ambient occlusion per vertex against an occluder mesh (plus a ground plane) */
export function bakeAO(target, occ, { rays = 72, max = 1.6, ground = true } = {}) {
  const g = occ.geometry(); if (ground) { const P = [...g.attributes.position.array], I = [...g.index.array], b = P.length / 3; P.push(-20, 0, -20, 20, 0, -20, 20, 0, 20, -20, 0, 20); I.push(b, b + 2, b + 1, b, b + 3, b + 2); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3)); g.setIndex(I); }
  const bvh = new MeshBVH(g), D = []; for (let i = 0; i < rays; i++) { const u = (i + 0.5) / rays, a = i * 2.399963, r = Math.sqrt(u); D.push([Math.cos(a) * r, Math.sin(a) * r, Math.sqrt(1 - u)]); }
  const ray = new THREE.Ray(), n = new THREE.Vector3(), t = new THREE.Vector3(), b = new THREE.Vector3(), memo = new Map(); target.ao = [];
  for (let i = 0; i < target.count; i++) { if (target.noAO[i]) { target.ao.push(255); continue; } n.set(target.n[i * 3], target.n[i * 3 + 1], target.n[i * 3 + 2]); const k = [target.p[i * 3], target.p[i * 3 + 1], target.p[i * 3 + 2]].map(v => v.toFixed(3)).join() + n.x.toFixed(1) + n.y.toFixed(1) + n.z.toFixed(1); if (memo.has(k)) { target.ao.push(memo.get(k)); continue; }
    t.set(Math.abs(n.y) > 0.9 ? 1 : 0, Math.abs(n.y) > 0.9 ? 0 : 1, 0).cross(n).normalize(); b.crossVectors(n, t); let s = 0;
    for (const d of D) { ray.origin.set(target.p[i * 3], target.p[i * 3 + 1], target.p[i * 3 + 2]).addScaledVector(n, 0.012); ray.direction.set(0, 0, 0).addScaledVector(t, d[0]).addScaledVector(b, d[1]).addScaledVector(n, d[2]); const h = bvh.raycastFirst(ray, THREE.DoubleSide, 0, max); s += h ? Math.min(1, h.distance / max) ** 0.8 * 0.6 : 1; }
    const v = Math.round(255 * clamp(s / rays)); memo.set(k, v); target.ao.push(v); }
  return target;
}
/** same container as common.pack_arrays */
export function writePack(file, meta, arrays) {
  const N = { Uint8Array: 'u8', Int8Array: 'i8', Uint16Array: 'u16', Int16Array: 'i16', Uint32Array: 'u32', Int32Array: 'i32', Float32Array: 'f32' }, hdr = {}, body = []; let off = 0;
  for (const k in arrays) { const a = arrays[k]; hdr[k] = [N[a.constructor.name], off, a.length]; const b = Buffer.from(a.buffer, a.byteOffset, a.byteLength), pad = (4 - b.length % 4) % 4; body.push(b, Buffer.alloc(pad)); off += b.length + pad; }
  let j = Buffer.from(JSON.stringify({ meta, arrays: hdr })); j = Buffer.concat([j, Buffer.alloc((4 - j.length % 4) % 4, 32)]); const len = Buffer.alloc(4); len.writeUInt32LE(j.length); fs.mkdirSync(path.dirname(file), { recursive: true }); const z = zlib.gzipSync(Buffer.concat([len, j, ...body]), { level: 9 }); fs.writeFileSync(file, z); return z.length;
}
/** quantise a list of LOD meshes into one pack */
export function packLods(file, meta, lods) {
  const V = lods.reduce((a, m) => a + m.count, 0), pos = new Int16Array(V * 4), nor = new Int8Array(V * 4), col = new Uint8Array(V * 4), mat = new Uint8Array(V * 4), ext = new Uint8Array(V * 4), uv = new Uint16Array(V * 2), idx = new Uint16Array(lods.reduce((a, m) => a + m.i.length, 0)); let mx = 0; for (const m of lods) for (const v of m.p) mx = Math.max(mx, Math.abs(v)); const sc = mx * 1.001 / 32767, L = []; let v0 = 0, i0 = 0;
  for (const m of lods) { if (m.count > 65535) throw new Error('too many vertices ' + m.count); for (let i = 0; i < m.count; i++) { const o = v0 + i; for (let k = 0; k < 3; k++) { pos[o * 4 + k] = Math.round(m.p[i * 3 + k] / sc); nor[o * 4 + k] = Math.round(clamp(m.n[i * 3 + k], -1, 1) * 127); col[o * 4 + k] = m.c[i * 3 + k]; } col[o * 4 + 3] = m.ao[i] ?? 255; for (let k = 0; k < 4; k++) { mat[o * 4 + k] = m.m[i * 4 + k]; ext[o * 4 + k] = m.x[i * 4 + k]; } uv[o * 2] = Math.round(clamp(m.u[i * 2]) * 65535); uv[o * 2 + 1] = Math.round(clamp(m.u[i * 2 + 1]) * 65535); } idx.set(m.i, i0); L.push([v0, m.count, i0, m.i.length]); v0 += m.count; i0 += m.i.length; }
  return writePack(file, { ...meta, scale: sc, lods: L }, { pos, nor, col, mat, ext, uv, idx });
}
