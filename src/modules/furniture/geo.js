// Tiny geometry builder used in the worker. Three streams: solid, glass, mesh (alpha textured). Vertex = pos, normal, colour, (roughness, metalness, kind, param), uv.
import { uvRect, K } from './layout.js';
const lin = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const newStream = () => ({ p: [], n: [], c: [], a: [], u: [], i: [] });
export class Geo {
  constructor(q = 0) { this.q = q; this.s = { solid: newStream(), glass: newStream(), mesh: newStream() }; this.cur = this.s.solid; this.m = [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]; this.st = []; this.ao = true; this.set(0x808080); }
  on(name) { this.cur = this.s[name]; return this; }
  set(hex, rough = 0.6, metal = 0, kind = K.paint, param = 0) { this.col = [lin(hex >> 16 & 255), lin(hex >> 8 & 255), lin(hex & 255)]; this.pr = [rough, metal, kind, param]; return this; }
  /** nested transform: rotation y, then optional pitch about x */
  at(x, y, z, ry, fn, rx = 0, s = 1) {
    const c = Math.cos(ry), d = Math.sin(ry), e = Math.cos(rx), f = Math.sin(rx), M = this.m; this.st.push(M);
    const L = [c * s, 0, -d * s, d * f * s, e * s, c * f * s, d * e * s, -f * s, c * e * s, x, y, z], o = new Array(12);      // columns: X, Y, Z, T
    for (let j = 0; j < 4; j++) for (let i = 0; i < 3; i++) o[j * 3 + i] = M[i] * L[j * 3] + M[3 + i] * L[j * 3 + 1] + M[6 + i] * L[j * 3 + 2] + (j === 3 ? M[9 + i] : 0);
    this.m = o; fn(this); this.m = this.st.pop(); return this;
  }
  v(x, y, z, nx, ny, nz, u = 0, w = 0) {
    const m = this.m, g = this.cur, a = m[0] * nx + m[3] * ny + m[6] * nz, b = m[1] * nx + m[4] * ny + m[7] * nz, c = m[2] * nx + m[5] * ny + m[8] * nz, l = Math.hypot(a, b, c) || 1, Y = m[1] * x + m[4] * y + m[7] * z + m[10];
    g.p.push(m[0] * x + m[3] * y + m[6] * z + m[9], Y, m[2] * x + m[5] * y + m[8] * z + m[11]); g.n.push(a / l, b / l, c / l);
    const k = this.ao ? 0.62 + 0.38 * Math.min(1, Math.max(0, Y / 0.4)) : 1; g.c.push(this.col[0] * k, this.col[1] * k, this.col[2] * k); g.a.push(this.pr[0], this.pr[1], this.pr[2], this.pr[3]); g.u.push(u, w); return g.p.length / 3 - 1;
  }
  tri(a, b, c) { this.cur.i.push(a, b, c); }
  /** ccw corners seen from outside; t = atlas rect name or [u0,v0,u1,v1]; metric uv otherwise */
  quad(a, b, c, d, t, both = false) {
    const U = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], V = [d[0] - a[0], d[1] - a[1], d[2] - a[2]]; let n = [U[1] * V[2] - U[2] * V[1], U[2] * V[0] - U[0] * V[2], U[0] * V[1] - U[1] * V[0]]; const l = Math.hypot(...n) || 1; n = n.map(x => x / l);
    const r = typeof t === 'string' ? uvRect(t) : t || [0, 0, Math.hypot(...U), Math.hypot(...V)];
    const f = (s, A, B, C, D) => { const q = [this.v(...A, n[0] * s, n[1] * s, n[2] * s, r[0], r[1]), this.v(...B, n[0] * s, n[1] * s, n[2] * s, r[2], r[1]), this.v(...C, n[0] * s, n[1] * s, n[2] * s, r[2], r[3]), this.v(...D, n[0] * s, n[1] * s, n[2] * s, r[0], r[3])]; s > 0 ? this.cur.i.push(q[0], q[1], q[2], q[0], q[2], q[3]) : this.cur.i.push(q[0], q[2], q[1], q[0], q[3], q[2]); };
    f(1, a, b, c, d); if (both) f(-1, a, b, c, d); return this;
  }
  /** box centred on x,z, y = bottom. b = bevel (only drawn at q 0). tex = {front,back,left,right,top: rect} */
  box(x, y, z, w, h, d, { ry = 0, b = 0, tex, bottom = false, rx = 0 } = {}) {
    if (ry || rx) return this.at(x, y, z, ry, g => g.box(0, 0, 0, w, h, d, { b, tex, bottom }), rx);
    const X = w / 2, Z = d / 2; if (this.q || b < 0.002) b = 0;
    const x0 = x - X, x1 = x + X, z0 = z - Z, z1 = z + Z, y1 = y + h, t = tex || {};
    const F = (k, A, B, C, D) => { if (t[k]) { const s = this.pr; this.pr = [s[0], s[1], t.lit ? K.litsign : K.sign, s[3]]; const c = this.col; this.col = t.keep ? c : [1, 1, 1]; this.quad(A, B, C, D, t[k]); this.pr = s; this.col = c; } else this.quad(A, B, C, D); };
    F('front', [x0 + b, y, z1], [x1 - b, y, z1], [x1 - b, y1 - b, z1], [x0 + b, y1 - b, z1]); F('back', [x1 - b, y, z0], [x0 + b, y, z0], [x0 + b, y1 - b, z0], [x1 - b, y1 - b, z0]);
    F('right', [x1, y, z1 - b], [x1, y, z0 + b], [x1, y1 - b, z0 + b], [x1, y1 - b, z1 - b]); F('left', [x0, y, z0 + b], [x0, y, z1 - b], [x0, y1 - b, z1 - b], [x0, y1 - b, z0 + b]);
    F('top', [x0 + b, y1, z1 - b], [x1 - b, y1, z1 - b], [x1 - b, y1, z0 + b], [x0 + b, y1, z0 + b]); if (bottom) this.quad([x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]);
    if (b) { const T = y1 - b; this.quad([x0 + b, T, z1], [x1 - b, T, z1], [x1 - b, y1, z1 - b], [x0 + b, y1, z1 - b]).quad([x1 - b, T, z0], [x0 + b, T, z0], [x0 + b, y1, z0 + b], [x1 - b, y1, z0 + b]).quad([x1, T, z1 - b], [x1, T, z0 + b], [x1 - b, y1, z0 + b], [x1 - b, y1, z1 - b]).quad([x0, T, z0 + b], [x0, T, z1 - b], [x0 + b, y1, z1 - b], [x0 + b, y1, z0 + b]);
      for (const [a, c, e, f] of [[x1 - b, z1, x1, z1 - b], [x1, z0 + b, x1 - b, z0], [x0 + b, z0, x0, z0 + b], [x0, z1 - b, x0 + b, z1]]) this.quad([a, y, c], [e, y, f], [e, T, f], [a, T, c]); }
    return this;
  }
  /** solid of revolution, profile [[r,y],...] bottom to top, smooth */
  lathe(x, z, prof, seg = 12, opts = {}) {
    const g = this.cur, N = prof.length, rows = []; let v = 0;
    for (let j = 0; j < N; j++) { const p = prof[j], a = prof[Math.max(0, j - 1)], b = prof[Math.min(N - 1, j + 1)]; let nr = b[1] - a[1], ny = a[0] - b[0]; const l = Math.hypot(nr, ny) || 1; nr /= l; ny /= l; if (j) v += Math.hypot(p[0] - prof[j - 1][0], p[1] - prof[j - 1][1]);
      const row = []; for (let i = 0; i <= seg; i++) { const t = i / seg * Math.PI * 2, c = Math.cos(t), s = Math.sin(t); row.push(this.v(x + c * p[0], p[1], z + s * p[0], c * nr, ny, s * nr, opts.uv ? opts.uv[0] + (1 - i / seg) * (opts.uv[2] - opts.uv[0]) : i / seg * 6.28 * Math.max(p[0], 0.05), opts.uv ? opts.uv[1] + (j / (N - 1)) * (opts.uv[3] - opts.uv[1]) : v)); } rows.push(row); }
    for (let j = 0; j < N - 1; j++) for (let i = 0; i < seg; i++) { const a = rows[j][i], b = rows[j][i + 1], c = rows[j + 1][i + 1], d = rows[j + 1][i]; if (prof[j][0] > 1e-5) g.i.push(a, c, b); if (prof[j + 1][0] > 1e-5) g.i.push(a, d, c); }
    return this;
  }
  cyl(x, y, z, r0, r1, h, seg = 12, cap = true) { this.lathe(x, z, [[r0, y], [r1, y + h]], seg); if (cap) this.disc(x, y + h, z, r1, seg); return this; }
  disc(x, y, z, r, seg = 12, up = 1) { const c = this.v(x, y, z, 0, up, 0), q = []; for (let i = 0; i <= seg; i++) { const t = i / seg * Math.PI * 2; q.push(this.v(x + Math.cos(t) * r, y, z + Math.sin(t) * r, 0, up, 0)); } for (let i = 0; i < seg; i++) up > 0 ? this.cur.i.push(c, q[i + 1], q[i]) : this.cur.i.push(c, q[i], q[i + 1]); return this; }
  /** round tube through 3D points; r number or [r0, r1] */
  tube(P, r, seg = 6, caps = false) {
    const n = P.length, g = this.cur, R = Array.isArray(r) ? r : [r, r]; let N = null, prev = null, len = 0;
    for (let k = 0; k < n; k++) { const a = P[Math.max(0, k - 1)], b = P[Math.min(n - 1, k + 1)]; let t = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]; const l = Math.hypot(...t) || 1; t = t.map(v => v / l);
      if (!N) N = Math.abs(t[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]; const dt = N[0] * t[0] + N[1] * t[1] + N[2] * t[2]; N = [N[0] - t[0] * dt, N[1] - t[1] * dt, N[2] - t[2] * dt]; const nl = Math.hypot(...N) || 1; N = N.map(v => v / nl); const B = [t[1] * N[2] - t[2] * N[1], t[2] * N[0] - t[0] * N[2], t[0] * N[1] - t[1] * N[0]];
      if (k) len += Math.hypot(P[k][0] - P[k - 1][0], P[k][1] - P[k - 1][1], P[k][2] - P[k - 1][2]); const rr = R[0] + (R[1] - R[0]) * k / (n - 1), row = [];
      for (let i = 0; i <= seg; i++) { const h = i / seg * Math.PI * 2, c = Math.cos(h), s = Math.sin(h), x = N[0] * c + B[0] * s, y = N[1] * c + B[1] * s, z = N[2] * c + B[2] * s; row.push(this.v(P[k][0] + x * rr, P[k][1] + y * rr, P[k][2] + z * rr, x, y, z, i / seg * 6.28 * rr, len)); }
      if (prev) for (let i = 0; i < seg; i++) g.i.push(prev[i], prev[i + 1], row[i + 1], prev[i], row[i + 1], row[i]);
      if (caps && (k === 0 || k === n - 1)) { const e = k ? 1 : -1, c0 = this.v(...P[k], t[0] * e, t[1] * e, t[2] * e), q = []; for (let i = 0; i <= seg; i++) { const h = i / seg * Math.PI * 2, c = Math.cos(h), s = Math.sin(h); q.push(this.v(P[k][0] + (N[0] * c + B[0] * s) * rr, P[k][1] + (N[1] * c + B[1] * s) * rr, P[k][2] + (N[2] * c + B[2] * s) * rr, t[0] * e, t[1] * e, t[2] * e)); } for (let i = 0; i < seg; i++) e > 0 ? g.i.push(c0, q[i], q[i + 1]) : g.i.push(c0, q[i + 1], q[i]); }
      prev = row; }
    return this;
  }
  /** straight square bar between points */
  bar(a, b, w, h = w) { const seg = 4; return this.tube([a, b], Math.max(w, h) * 0.707, seg); }
  ring(x, y, z, R, r, seg = 16, s2 = 6, ax = 'x') { const P = []; for (let i = 0; i <= seg; i++) { const t = i / seg * Math.PI * 2, c = Math.cos(t) * R, s = Math.sin(t) * R; P.push(ax === 'x' ? [x, y + c, z + s] : ax === 'z' ? [x + s, y + c, z] : [x + c, y, z + s]); } return this.tube(P, r, s2); }
  ball(x, y, z, r, seg = 10, sy = 1) { const p = []; const n = Math.max(3, seg >> 1); for (let j = 0; j <= n; j++) { const t = -Math.PI / 2 + j / n * Math.PI; p.push([Math.max(0, Math.cos(t) * r), y + Math.sin(t) * r * sy]); } return this.lathe(x, z, p, seg); }
  bake() {
    const o = {}; for (const k in this.s) { const s = this.s[k]; if (!s.i.length) continue; const n = s.p.length / 3, N = new Int8Array(n * 4), C = new Uint8Array(n * 4), A = new Uint8Array(n * 4);
      for (let i = 0; i < n; i++) { for (let j = 0; j < 3; j++) { N[i * 4 + j] = Math.round(s.n[i * 3 + j] * 127); C[i * 4 + j] = Math.min(255, Math.round(Math.sqrt(s.c[i * 3 + j]) * 255)); } C[i * 4 + 3] = 255; A[i * 4] = s.a[i * 4] * 255; A[i * 4 + 1] = s.a[i * 4 + 1] * 255; A[i * 4 + 2] = s.a[i * 4 + 2]; A[i * 4 + 3] = s.a[i * 4 + 3]; }
      o[k] = { p: new Float32Array(s.p), n: N, c: C, a: A, u: new Float32Array(s.u), i: new Uint32Array(s.i) }; } return o;
  }
}
