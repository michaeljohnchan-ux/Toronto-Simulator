// Growable geometry with the uber-shader vertex format. All coordinates relative to the tile corner.
export class Geo {
  constructor(cap = 4096) { this.nv = 0; this.ni = 0; this._alloc(cap); this.idx = new Uint32Array(cap * 2);
    this.kind = [0, 0, 0, 0]; this.col = [200, 200, 200, 0]; this.sz = [100, 100]; this.wn = [0, 0, 255, 255]; }
  _alloc(n) { const o = this, g = (T, k, old) => { const a = new T(n * k); if (old) a.set(old); return a; }; o.pos = g(Float32Array, 3, o.pos); o.nor = g(Int8Array, 4, o.nor); o.uv = g(Float32Array, 2, o.uv); o.cell = g(Int16Array, 2, o.cell); o.size = g(Uint16Array, 2, o.size); o.wina = g(Uint8Array, 4, o.wina); o.knd = g(Uint8Array, 4, o.knd); o.clr = g(Uint8Array, 4, o.clr); this.cap = n; }
  room(v, i) { if (this.nv + v > this.cap) this._alloc(Math.max(this.cap * 2, this.nv + v)); if (this.ni + i > this.idx.length) { const a = new Uint32Array(Math.max(this.idx.length * 2, this.ni + i)); a.set(this.idx); this.idx = a; } }
  /** material state for following vertices */
  mat(kind, layer, seed, flags, rgb, misc = 0) { this.kind = [kind, layer, seed & 255, flags]; this.col = [rgb[0], rgb[1], rgb[2], misc]; return this; }
  win(x0, y0, x1, y1) { this.wn = [x0 * 255, y0 * 255, x1 * 255, y1 * 255]; return this; }
  csize(w, h) { this.sz = [Math.min(65535, w * 100), Math.min(65535, h * 100)]; return this; }
  v(x, y, z, nx, ny, nz, u, w, cu = 0, cv = 0) {
    const i = this.nv++, a = i * 2, b = i * 3, c = i * 4; this.pos[b] = x; this.pos[b + 1] = y; this.pos[b + 2] = z; this.nor[c] = Math.round(nx * 127); this.nor[c + 1] = Math.round(ny * 127); this.nor[c + 2] = Math.round(nz * 127);
    this.uv[a] = u; this.uv[a + 1] = w; this.cell[a] = Math.round(cu * 64); this.cell[a + 1] = Math.round(cv * 64); this.size[a] = this.sz[0]; this.size[a + 1] = this.sz[1];
    const k = this.kind, q = this.col, n = this.wn; for (let j = 0; j < 4; j++) { this.wina[c + j] = n[j]; this.knd[c + j] = k[j]; this.clr[c + j] = q[j]; } return i;
  }
  tri(a, b, c) { this.idx[this.ni++] = a; this.idx[this.ni++] = b; this.idx[this.ni++] = c; }
  /** planar quad a,b,c,d counter-clockwise from outside. uv in metres along ab / ad starting at (u0,v0). cells: [c0,r0,c1,r1] mapped to the corners */
  quad(a, b, c, d, u0 = 0, v0 = 0, cells = null) {
    this.room(4, 6); const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2]; let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz);
    if (l < 1e-7) { const wx = c[0] - a[0], wy = c[1] - a[1], wz = c[2] - a[2]; nx = uy * wz - uz * wy; ny = uz * wx - ux * wz; nz = ux * wy - uy * wx; l = Math.hypot(nx, ny, nz) || 1; } nx /= l; ny /= l; nz /= l;
    const w = Math.hypot(ux, uy, uz), h = Math.hypot(vx, vy, vz), q = cells || [0, 0, 1, 1];
    const i = this.v(a[0], a[1], a[2], nx, ny, nz, u0, v0, q[0], q[1]); this.v(b[0], b[1], b[2], nx, ny, nz, u0 + w, v0, q[2], q[1]); this.v(c[0], c[1], c[2], nx, ny, nz, u0 + w, v0 + h, q[2], q[3]); this.v(d[0], d[1], d[2], nx, ny, nz, u0, v0 + h, q[0], q[3]);
    this.tri(i, i + 1, i + 2); this.tri(i, i + 2, i + 3);
  }
  /** vertical wall rectangle: edge e {ax,az,dx,dz} from s0 to s1 metres along it, y0..y1, pushed out by off */
  wall(e, s0, s1, y0, y1, base, off = 0, cells = null) {
    this.room(4, 6); const nx = -e.dz, nz = e.dx, x0 = e.ax + e.dx * s0 + nx * off, z0 = e.az + e.dz * s0 + nz * off, x1 = e.ax + e.dx * s1 + nx * off, z1 = e.az + e.dz * s1 + nz * off, q = cells || [0, 0, 1, 1];
    const i = this.v(x0, y0, z0, nx, 0, nz, s0, y0 - base, q[0], q[1]); this.v(x1, y0, z1, nx, 0, nz, s1, y0 - base, q[2], q[1]); this.v(x1, y1, z1, nx, 0, nz, s1, y1 - base, q[2], q[3]); this.v(x0, y1, z0, nx, 0, nz, s0, y1 - base, q[0], q[3]);
    this.tri(i, i + 1, i + 2); this.tri(i, i + 2, i + 3);
  }
  /** box in an edge frame: s0..s1 along the edge, y0..y1, out0..out1 outward. skip: string of faces to omit among 'l r t b f k' (k = back, omitted by default) */
  ebox(e, s0, s1, y0, y1, o0, o1, base = 0, skip = 'k') {
    if (this.rec && (o1 > 0.16 || o0 < -0.1)) this.mark(e, s0, s1, y0, y1, o0, o1);
    const nx = -e.dz, nz = e.dx, P = (s, y, o) => [e.ax + e.dx * s + nx * o, y, e.az + e.dz * s + nz * o], C = this.cellsOverride || null;
    if (!skip.includes('f')) this.quad(P(s0, y0, o1), P(s1, y0, o1), P(s1, y1, o1), P(s0, y1, o1), s0, y0 - base, C);
    if (!skip.includes('l')) this.quad(P(s0, y0, o0), P(s0, y0, o1), P(s0, y1, o1), P(s0, y1, o0), o0, y0 - base, C);
    if (!skip.includes('r')) this.quad(P(s1, y0, o1), P(s1, y0, o0), P(s1, y1, o0), P(s1, y1, o1), o0, y0 - base, C);
    if (!skip.includes('t')) this.quad(P(s0, y1, o1), P(s1, y1, o1), P(s1, y1, o0), P(s0, y1, o0), s0, o0, C);
    if (!skip.includes('b')) this.quad(P(s0, y0, o0), P(s1, y0, o0), P(s1, y0, o1), P(s0, y0, o1), s0, o0, C);
    if (!skip.includes('k')) this.quad(P(s1, y0, o0), P(s0, y0, o0), P(s0, y1, o0), P(s1, y1, o0), s0, y0 - base, C);
  }
  /** remember a box as something to bump into: four corners, bottom, top (this.rec: only for the relief cells, see worker.js) */
  mark(e, s0, s1, y0, y1, o0, o1) { const nx = -e.dz, nz = e.dx, X = (s, o) => e.ax + e.dx * s + nx * o, Z = (s, o) => e.az + e.dz * s + nz * o; this.rec.push(X(s0, o0), Z(s0, o0), X(s1, o0), Z(s1, o0), X(s1, o1), Z(s1, o1), X(s0, o1), Z(s0, o1), y0, y1); }
  /** axis box centred at x,z with direction (ux,uz); y0 bottom */
  box(x, z, ux, uz, hl, hw, y0, y1, opt = {}) {
    const e = { ax: x - ux * hl - uz * hw * 1 * -1 * -1, az: z - uz * hl + ux * hw, dx: ux, dz: uz };   // front edge: outward normal (-uz, ux)
    e.ax = x - ux * hl - uz * hw; e.az = z - uz * hl + ux * hw; this.ebox(e, 0, 2 * hl, y0, y1, -2 * hw, 0, opt.base ?? y0, opt.skip ?? 'b');
  }
  /** flat horizontal polygon (rings) at height y. down = faces the ground */
  flat(tri, y, down = false, cellScale = 0) { const [pts, t] = tri; this.room(pts.length, t.length); const b = this.nv, ny = down ? -1 : 1; for (const p of pts) this.v(p[0], typeof y === 'function' ? y(p[0], p[1]) : y, p[1], 0, ny, 0, p[0], -p[1]); for (let i = 0; i < t.length; i += 3) down ? this.tri(b + t[i], b + t[i + 2], b + t[i + 1]) : this.tri(b + t[i], b + t[i + 1], b + t[i + 2]); }
  /** sloped planar polygon with height function; uv.x along the eave (horizontal), uv.y up the slope */
  slope(tri, yf, down = false) {
    const [pts, t] = tri; if (!t.length) return; this.room(pts.length, t.length); const P = pts.map(p => [p[0], yf(p[0], p[1]), p[1]]); let nx = 0, ny = 0, nz = 0;
    for (let i = 0; i < t.length; i += 3) { const a = P[t[i]], b = P[t[i + 1]], c = P[t[i + 2]], ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2]; nx += uy * vz - uz * vy; ny += uz * vx - ux * vz; nz += ux * vy - uy * vx; } let l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l; if (ny < 0) { nx = -nx; ny = -ny; nz = -nz; }
    // T = cross(up,N) normalised, B = cross(N,T)
    let tx = nz, tz = -nx, tl = Math.hypot(tx, tz); if (tl < 1e-4) { tx = 1; tz = 0; tl = 1; } tx /= tl; tz /= tl; const bx = ny * tz, by = nz * tx - nx * tz, bz = -ny * tx, s = down ? -1 : 1, b0 = this.nv;
    for (const p of P) this.v(p[0], p[1], p[2], nx * s, ny * s, nz * s, p[0] * tx + p[2] * tz, p[0] * bx + p[1] * by + p[2] * bz); for (let i = 0; i < t.length; i += 3) down ? this.tri(b0 + t[i], b0 + t[i + 2], b0 + t[i + 1]) : this.tri(b0 + t[i], b0 + t[i + 1], b0 + t[i + 2]);
  }
  /** vertical-axis cylinder / cone with n sides */
  cyl(x, z, y0, y1, r0, r1 = r0, n = 8, cap = true) {
    if (this.rec) this.rec.push(x - r0, z - r0, x + r0, z - r0, x + r0, z + r0, x - r0, z + r0, y0, y1);
    this.room(n * 4 + n + 1, n * 9); for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2, b = (i + 1) / n * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b), ny = (r0 - r1) / Math.max(1e-3, y1 - y0);
      const k = this.v(x + cb * r0, y0, z + sb * r0, cb, ny, sb, (i + 1) / n * 6.283 * r0, 0, 0, 0); this.v(x + ca * r0, y0, z + sa * r0, ca, ny, sa, i / n * 6.283 * r0, 0, 1, 0); this.v(x + ca * r1, y1, z + sa * r1, ca, ny, sa, i / n * 6.283 * r0, y1 - y0, 1, 1); this.v(x + cb * r1, y1, z + sb * r1, cb, ny, sb, (i + 1) / n * 6.283 * r0, y1 - y0, 0, 1); this.tri(k, k + 1, k + 2); this.tri(k, k + 2, k + 3); }
    if (cap && r1 > 0.02) { const c = this.v(x, y1, z, 0, 1, 0, 0, 0, 0.5, 0.5); for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; this.v(x + Math.cos(a) * r1, y1, z + Math.sin(a) * r1, 0, 1, 0, Math.cos(a) * r1, Math.sin(a) * r1, 0.5 + 0.5 * Math.cos(a), 0.5 + 0.5 * Math.sin(a)); } for (let i = 0; i < n; i++) this.tri(c, c + 1 + (i + 1) % n, c + 1 + i); }
  }
  /** thin square strut between two 3D points */
  strut(a, b, w) { if (this.rec && Math.hypot(b[0] - a[0], b[2] - a[2]) < 0.4) { const x0 = Math.min(a[0], b[0]) - w / 2, x1 = Math.max(a[0], b[0]) + w / 2, z0 = Math.min(a[2], b[2]) - w / 2, z1 = Math.max(a[2], b[2]) + w / 2; this.rec.push(x0, z0, x1, z0, x1, z1, x0, z1, Math.min(a[1], b[1]), Math.max(a[1], b[1])); } const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d) || 1, k = d.map(v => v / l); let s = Math.abs(k[1]) > 0.9 ? [1, 0, 0] : [-k[2], 0, k[0]]; const sl = Math.hypot(...s); s = s.map(v => v / sl * w / 2); const t = [k[1] * s[2] - k[2] * s[1], k[2] * s[0] - k[0] * s[2], k[0] * s[1] - k[1] * s[0]];
    const C = [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([p, q]) => [s[0] * p + t[0] * q, s[1] * p + t[1] * q, s[2] * p + t[2] * q]); for (let i = 0; i < 4; i++) { const p = C[i], q = C[(i + 1) % 4]; this.quad([a[0] + q[0], a[1] + q[1], a[2] + q[2]], [a[0] + p[0], a[1] + p[1], a[2] + p[2]], [b[0] + p[0], b[1] + p[1], b[2] + p[2]], [b[0] + q[0], b[1] + q[1], b[2] + q[2]]); } }
  /** trimmed copies for transfer */
  finish() { const n = this.nv; return { nv: n, ni: this.ni, pos: this.pos.slice(0, n * 3), nor: this.nor.slice(0, n * 4), uv: this.uv.slice(0, n * 2), cell: this.cell.slice(0, n * 2), size: this.size.slice(0, n * 2), win: this.wina.slice(0, n * 4), knd: this.knd.slice(0, n * 4), clr: this.clr.slice(0, n * 4), idx: n > 65535 ? this.idx.slice(0, this.ni) : Uint16Array.from(this.idx.subarray(0, this.ni)) }; }
}
export const buffers = (g) => g ? [g.pos.buffer, g.nor.buffer, g.uv.buffer, g.cell.buffer, g.size.buffer, g.win.buffer, g.knd.buffer, g.clr.buffer, g.idx.buffer] : [];
