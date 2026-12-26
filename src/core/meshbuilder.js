import * as THREE from 'three';
/** Accumulates geometry per material key and bakes ONE mesh per material. UVs are in METRES (u along the surface, v up),
 *  so tiling materials and createFacade() work directly. All polys are [[x,z],...] in any winding.
 *  const b = new MeshBuilder(); b.prism('glass', poly, 0, 120); b.box('conc', cx,y,cz, w,h,d, rotY); const g = b.build({glass: matA, conc: matB}); */
export class MeshBuilder {
  constructor() { this.b = new Map(); this.m = new THREE.Matrix4(); this.stack = []; }
  _g(k) { let g = this.b.get(k); if (!g) this.b.set(k, g = { p: [], n: [], u: [], i: [] }); return g; }
  push(matrix) { this.stack.push(this.m.clone()); this.m.multiply(matrix); return this; }
  pop() { this.m.copy(this.stack.pop()); return this; }
  at(x, y, z, rotY = 0, s = 1, fn) { this.push(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rotY), new THREE.Vector3(s, s, s))); fn(this); return this.pop(); }
  _v(g, x, y, z, nx, ny, nz, u, v) { const e = this.m.elements; g.p.push(e[0] * x + e[4] * y + e[8] * z + e[12], e[1] * x + e[5] * y + e[9] * z + e[13], e[2] * x + e[6] * y + e[10] * z + e[14]);
    let a = e[0] * nx + e[4] * ny + e[8] * nz, b = e[1] * nx + e[5] * ny + e[9] * nz, c = e[2] * nx + e[6] * ny + e[10] * nz; const l = Math.hypot(a, b, c) || 1; g.n.push(a / l, b / l, c / l); g.u.push(u, v); return g.p.length / 3 - 1; }
  /** corners counter-clockwise seen from outside; uv metric unless uvs given */
  quad(k, a, b, c, d, uvs) {
    const g = this._g(k), U = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], V = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
    let n = [U[1] * V[2] - U[2] * V[1], U[2] * V[0] - U[0] * V[2], U[0] * V[1] - U[1] * V[0]]; if (Math.hypot(...n) < 1e-9) { const W = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]; n = [U[1] * W[2] - U[2] * W[1], U[2] * W[0] - U[0] * W[2], U[0] * W[1] - U[1] * W[0]]; }
    const w = Math.hypot(...U), h = Math.hypot(...V), t = uvs || [[0, 0], [w, 0], [w, h], [0, h]], q = [a, b, c, d].map((p, i) => this._v(g, p[0], p[1], p[2], n[0], n[1], n[2], t[i][0], t[i][1]));
    g.i.push(q[0], q[1], q[2], q[0], q[2], q[3]); return this;
  }
  tri(k, a, b, c) { const g = this._g(k), U = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], V = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], n = [U[1] * V[2] - U[2] * V[1], U[2] * V[0] - U[0] * V[2], U[0] * V[1] - U[1] * V[0]];
    const q = [a, b, c].map(p => this._v(g, p[0], p[1], p[2], n[0], n[1], n[2], p[0], p[2])); g.i.push(...q); return this; }
  box(k, x, y, z, w, h, d, rotY = 0, opts = {}) {      // y = BOTTOM of the box
    return this.at(x, y, z, rotY, 1, () => { const a = w / 2, c = d / 2;
      this.quad(k, [-a, 0, c], [a, 0, c], [a, h, c], [-a, h, c]).quad(k, [a, 0, -c], [-a, 0, -c], [-a, h, -c], [a, h, -c]).quad(k, [a, 0, c], [a, 0, -c], [a, h, -c], [a, h, c]).quad(k, [-a, 0, -c], [-a, 0, c], [-a, h, c], [-a, h, -c]);
      this.quad(opts.top || k, [-a, h, c], [a, h, c], [a, h, -c], [-a, h, -c]); if (opts.bottom) this.quad(opts.bottom === true ? k : opts.bottom, [-a, 0, -c], [a, 0, -c], [a, 0, c], [-a, 0, c]); });
  }
  static ccw(poly) { let s = 0; for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length]; s += a[0] * b[1] - b[0] * a[1]; } return s > 0 ? poly : poly.slice().reverse(); }
  /** vertical extrusion of a footprint. opts {cap: materialKey|false, floor, topScale, topPoly (same length), smooth, holes} */
  prism(k, poly, y0, y1, opts = {}) {
    const P = MeshBuilder.ccw(poly), rev = P !== poly; let T = opts.topPoly ? (rev ? opts.topPoly.slice().reverse() : opts.topPoly) : P;
    if (opts.topScale != null) { let cx = 0, cz = 0; P.forEach(p => { cx += p[0]; cz += p[1]; }); cx /= P.length; cz /= P.length; T = P.map(p => [cx + (p[0] - cx) * opts.topScale, cz + (p[1] - cz) * opts.topScale]); }
    const g = this._g(k), N = P.length; let u = 0; const nor = P.map((a, i) => { const b = P[(i + 1) % N], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[1] - a[1]) / l, -(b[0] - a[0]) / l]; });
    for (let i = 0; i < N; i++) { const j = (i + 1) % N, a = P[i], b = P[j], c = T[j], d = T[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l < 1e-4) continue;
      const n = nor[i], na = opts.smooth ? [n[0] + nor[(i + N - 1) % N][0], n[1] + nor[(i + N - 1) % N][1]] : n, nb = opts.smooth ? [n[0] + nor[j][0], n[1] + nor[j][1]] : n;
      const lean = ((a[0] - d[0]) * n[0] + (a[1] - d[1]) * n[1]) / Math.max(1e-6, y1 - y0);
      const q = [this._v(g, b[0], y0, b[1], nb[0], lean, nb[1], u + l, y0), this._v(g, a[0], y0, a[1], na[0], lean, na[1], u, y0), this._v(g, d[0], y1, d[1], na[0], lean, na[1], u, y1), this._v(g, c[0], y1, c[1], nb[0], lean, nb[1], u + l, y1)];
      g.i.push(q[0], q[1], q[2], q[0], q[2], q[3]); u += l; }
    if (opts.cap !== false) this.cap(opts.cap || k, T, y1, opts.holes); if (opts.floor) this.cap(opts.floor === true ? k : opts.floor, P, y0, null, true); return this;
  }
  /** flat polygon at height y (up-facing, or down-facing when flip) */
  cap(k, poly, y, holes, flip) {
    const c = poly.map(p => new THREE.Vector2(p[0], p[1])), h = (holes || []).map(r => r.map(p => new THREE.Vector2(p[0], p[1]))), f = THREE.ShapeUtils.triangulateShape(c, h), all = c.concat(...h), g = this._g(k), o = all.map(p => this._v(g, p.x, y, p.y, 0, flip ? -1 : 1, 0, p.x, p.y));
    for (const [a, b, d] of f) { const A = all[a], B = all[b], D = all[d], s = (B.x - A.x) * (D.y - A.y) - (B.y - A.y) * (D.x - A.x); (s < 0) !== !!flip ? g.i.push(o[a], o[b], o[d]) : g.i.push(o[a], o[d], o[b]); } return this;
  }
  cyl(k, x, y0, z, r0, r1, h, seg = 32, opts = {}) { const p = r => Array.from({ length: seg }, (_, i) => [x + Math.cos(i / seg * Math.PI * 2) * r, z + Math.sin(i / seg * Math.PI * 2) * r]); return this.prism(k, p(r0), y0, y0 + h, { smooth: true, topPoly: p(Math.max(r1, 1e-3)), ...opts }); }
  /** surface of revolution about the y axis at (x,z): profile [[r,y],...] bottom -> top */
  lathe(k, x, z, profile, seg = 48) { const g = this.add(k, new THREE.LatheGeometry(profile.map(p => new THREE.Vector2(p[0], p[1])), seg), new THREE.Matrix4().makeTranslation(x, 0, z)); return g; }
  /** beam of rectangular (w,h) or round (r) section between two 3D points */
  beam(k, a, b, w, h = w, round = 0) { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), L = A.distanceTo(B), geo = round ? new THREE.CylinderGeometry(w / 2, w / 2, L, round, 1, true) : new THREE.BoxGeometry(w, L, h), dir = B.clone().sub(A).normalize(), q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir); return this.add(k, geo, new THREE.Matrix4().compose(A.add(B).multiplyScalar(0.5), q, new THREE.Vector3(1, 1, 1))); }
  /** merge any BufferGeometry (three primitives, Extrude, Tube...) */
  add(k, geo, matrix) { const g = this._g(k), P = geo.attributes.position, N = geo.attributes.normal || (geo.computeVertexNormals(), geo.attributes.normal), U = geo.attributes.uv, base = g.p.length / 3; if (matrix) this.push(matrix);
    for (let i = 0; i < P.count; i++) this._v(g, P.getX(i), P.getY(i), P.getZ(i), N.getX(i), N.getY(i), N.getZ(i), U ? U.getX(i) : 0, U ? U.getY(i) : 0); if (matrix) this.pop();
    if (geo.index) for (let i = 0; i < geo.index.count; i++) g.i.push(base + geo.index.getX(i)); else for (let i = 0; i < P.count; i++) g.i.push(base + i); return this; }
  build(mats, { cast = true, receive = true } = {}) {
    const G = new THREE.Group(); for (const [k, g] of this.b) { if (!g.i.length) continue; const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(g.p, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(g.n, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(g.u, 2));
      geo.setIndex(g.p.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(g.i, 1) : new THREE.Uint16BufferAttribute(g.i, 1)); if (!mats[k]) console.warn('MeshBuilder: no material for', k); const m = new THREE.Mesh(geo, mats[k] || new THREE.MeshStandardMaterial({ color: 0xff00ff })); m.name = k; m.castShadow = cast; m.receiveShadow = receive; G.add(m); } return G;
  }
}
