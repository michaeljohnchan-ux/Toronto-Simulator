// Growable indexed geometry buffers for the worker. Vertex: pos f32x3, normal i8x4, uv f32x2, colour u8x4 (sRGB-ish linear 0..1; alpha = metal 0..0.5 / glow 1).
export class Geo {
  static tag = ''; static rec = false;            // tools/scan-structures.mjs records which part every triangle belongs to
  constructor() { this.cap = 4096; this.n = 0; this.ic = 8192; this.m = 0; this.p = new Float32Array(this.cap * 3); this.no = new Int8Array(this.cap * 4); this.uv = new Float32Array(this.cap * 2); this.c = new Uint8Array(this.cap * 4); this.i = new Uint32Array(this.ic); }
  _grow(a, l) { const b = new a.constructor(l); b.set(a); return b; }
  v(x, y, z, nx, ny, nz, u, v, c) {
    if (this.n >= this.cap) { const k = this.cap *= 2; this.p = this._grow(this.p, k * 3); this.no = this._grow(this.no, k * 4); this.uv = this._grow(this.uv, k * 2); this.c = this._grow(this.c, k * 4); }
    const n = this.n++; this.p[n * 3] = x; this.p[n * 3 + 1] = y; this.p[n * 3 + 2] = z; this.no[n * 4] = nx * 127; this.no[n * 4 + 1] = ny * 127; this.no[n * 4 + 2] = nz * 127; this.uv[n * 2] = u; this.uv[n * 2 + 1] = v;
    this.c[n * 4] = Math.min(255, c[0] * 255); this.c[n * 4 + 1] = Math.min(255, c[1] * 255); this.c[n * 4 + 2] = Math.min(255, c[2] * 255); this.c[n * 4 + 3] = (c[3] ?? 0) * 255; return n;
  }
  t(a, b, c) { if (Geo.rec) (this.tg ||= []).push(Geo.tag); if (this.m + 3 > this.ic) this.i = this._grow(this.i, this.ic *= 2); this.i[this.m++] = a; this.i[this.m++] = b; this.i[this.m++] = c; }
  /** a,b,c,d = [x,y,z] counter-clockwise from outside; uv metric (u along ab) unless given */
  q(a, b, c, d, col, uv) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2]; let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz);
    if (l < 1e-7) { const wx = c[0] - a[0], wy = c[1] - a[1], wz = c[2] - a[2]; nx = uy * wz - uz * wy; ny = uz * wx - ux * wz; nz = ux * wy - uy * wx; l = Math.hypot(nx, ny, nz); if (l < 1e-7) return; }
    nx /= l; ny /= l; nz /= l; let U = uv; if (!U) { const w = Math.hypot(ux, uy, uz), h = Math.hypot(vx, vy, vz), s = (a[0] + a[2]) * .37, t = Math.abs(ny) > .7 ? a[2] : a[1]; U = [s, t, s + w, t, s + w, t + h, s, t + h]; }
    const i = this.v(a[0], a[1], a[2], nx, ny, nz, U[0], U[1], col), j = this.v(b[0], b[1], b[2], nx, ny, nz, U[2], U[3], col), k = this.v(c[0], c[1], c[2], nx, ny, nz, U[4], U[5], col), m = this.v(d[0], d[1], d[2], nx, ny, nz, U[6], U[7], col); this.t(i, j, k); this.t(i, k, m);
  }
  /** oriented box: centre bottom (x,y,z), half sizes along unit horizontal axis (ax,az) = a, across = b, height h */
  box(x, y, z, ax, az, a, b, h, col, bottom = false) { const f = (s, t, y0) => [x + ax * a * s - az * b * t, y0, z + az * a * s + ax * b * t], y1 = y + h, A = f(-1, -1, y), B = f(1, -1, y), C = f(1, 1, y), D = f(-1, 1, y), E = f(-1, -1, y1), F = f(1, -1, y1), G = f(1, 1, y1), H = f(-1, 1, y1);
    this.q(B, A, E, F, col); this.q(D, C, G, H, col); this.q(A, D, H, E, col); this.q(C, B, F, G, col); this.q(H, G, F, E, col); if (bottom) this.q(A, B, C, D, col); }
  /** beam between two points, square section w x h */
  beam(a, b, w, h, col) {
    let dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2]; const l = Math.hypot(dx, dy, dz); if (l < 1e-4) return; dx /= l; dy /= l; dz /= l; let sx = -dz, sz = dx; const s = Math.hypot(sx, sz); if (s < 1e-3) { sx = 1; sz = 0; } else { sx /= s; sz /= s; }
    const ux = dy * sz, uy = dz * sx - dx * sz, uz = -dy * sx; const f = (p, i, j) => [p[0] + sx * w / 2 * i - ux * h / 2 * j, p[1] - uy * h / 2 * j, p[2] + sz * w / 2 * i - uz * h / 2 * j];
    const P = [[-1, -1], [1, -1], [1, 1], [-1, 1]]; for (let k = 0; k < 4; k++) { const [i, j] = P[k], [m, n] = P[(k + 1) % 4]; this.q(f(a, i, j), f(a, m, n), f(b, m, n), f(b, i, j), col); }
  }
  out() { return this.m ? { p: this.p.slice(0, this.n * 3), no: this.no.slice(0, this.n * 4), uv: this.uv.slice(0, this.n * 2), c: this.c.slice(0, this.n * 4), i: this.n < 65536 ? new Uint16Array(this.i.subarray(0, this.m)) : this.i.slice(0, this.m) } : null; }
}
