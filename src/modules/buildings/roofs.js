// Pitched roofs. Two generators: lower envelope of planes (rect-like footprints, any rt) and straight skeleton (L/T/U plans).
import { K, F, L } from './consts.js';
import * as P from './poly.js';

/** planes [a,b,c] : height above the eave line = a*x + b*z + c  (>=0 inside). lower envelope = roof */
function planesFor(B, bx) {
  const { ux, uz, cx, cz, hl, hw } = bx, vx = -uz, vz = ux, rh = B.rh, pl = [];
  const side = (nx, nz, half, rise, run) => { const k = rise / Math.max(0.3, run); return [-nx * k, -nz * k, (nx * cx + nz * cz + half) * k]; };   // zero at distance `half` from centre along n, rising inwards
  switch (B.rt) {
    case 1: pl.push(side(vx, vz, hw, rh, hw), side(-vx, -vz, hw, rh, hw)); break;
    case 2: { const run = Math.min(hw, hl * 0.95); pl.push(side(vx, vz, hw, rh, hw), side(-vx, -vz, hw, rh, hw), side(ux, uz, hl, rh, run), side(-ux, -uz, hl, rh, run)); break; }
    case 3: pl.push(side(vx, vz, hw, rh, hw), side(-vx, -vz, hw, rh, hw), side(ux, uz, hl, rh, hl), side(-ux, -uz, hl, rh, hl)); break;
    case 4: { const run = Math.min(1.4, hw * 0.4); pl.push(side(vx, vz, hw, rh * 0.86, run), side(-vx, -vz, hw, rh * 0.86, run), side(ux, uz, hl, rh * 0.86, run), side(-ux, -uz, hl, rh * 0.86, run)); const s = (a) => { const q = side(...a, rh * 0.14, a[2] - run); q[2] += rh * 0.86 - run * rh * 0.14 / Math.max(0.3, a[2] - run); return q; }; pl.push(s([vx, vz, hw]), s([-vx, -vz, hw])); break; }
    case 6: { pl.push([vx * rh / (2 * hw), vz * rh / (2 * hw), rh / 2 - (vx * cx + vz * cz) * rh / (2 * hw)]); break; }
    case 7: { const y1 = rh * 0.62, r1 = hw * 0.32; for (const s of [1, -1]) { pl.push(side(vx * s, vz * s, hw, y1, r1)); const q = side(vx * s, vz * s, hw, rh - y1, hw - r1); q[2] += y1 - r1 * (rh - y1) / (hw - r1); pl.push(q); } break; }
    case 8: for (let i = 0; i <= 6; i++) { const a = (i / 6 - 0.5) * Math.PI * 0.92, t = Math.sin(a), y = Math.cos(a), k = -Math.tan(a) * rh / hw; pl.push([vx * k, vz * k, y * rh - k * (t * hw) - k * (vx * cx + vz * cz)]); } break;
    default: return null;
  }
  return pl;
}
export const evalPlanes = (pl, x, z) => { let m = 1e9; for (const p of pl) m = Math.min(m, p[0] * x + p[1] * z + p[2]); return m; };

/** Computes the roof of a building once: {faces:[{pts:[[x,z]], f(x,z)}], top(x,z) , prof(edge)->[[s,y]...]} heights relative to the eave */
export function roofModel(B, over) {
  const key = over ? 'rm1' : 'rm0'; if (B[key] !== undefined) return B[key]; let out = null; const poly = B.poly;
  const d = B.edges.filter(e => e.r === 0).map(e => e.cls === 'p' ? 0.02 : over), P2 = over ? P.offset(poly, d) : poly;
  let bx = P.box(poly, B.ru[0], B.ru[1]); const fill = B.area / Math.max(1, 4 * bx.hl * bx.hw), mb = P.minBox(poly); if (mb.hl * mb.hw < bx.hl * bx.hw * 0.82) { const s = Math.abs(mb.ux * B.ru[0] + mb.uz * B.ru[1]); bx = s > 0.707 ? mb : { ux: -mb.uz, uz: mb.ux, cx: mb.cx, cz: mb.cz, hl: mb.hw, hw: mb.hl }; }
  const fill2 = B.area / Math.max(1, 4 * bx.hl * bx.hw);
  if ((B.rt === 1 || B.rt === 2) && fill2 < 0.86 && poly.length > 4 && poly.length < 40) {
    const S = P.skeleton(P2); if (S && S.tmax > 0.8) { const k = B.rh / S.tmax, faces = [], gab = new Map();
      if (B.rt === 1) for (const f of S.faces) if (f.pts.length === 3 && d[f.edge] > 0 | 1) { const a = f.pts[0], b = f.pts[1], s = f.pts[2], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l > 14 || s[2] < 0.6) continue; const t = Math.max(0.2, Math.min(0.8, ((s[0] - a[0]) * (b[0] - a[0]) + (s[1] - a[1]) * (b[1] - a[1])) / (l * l))); gab.set(f.ids[2], { x: a[0] + (b[0] - a[0]) * t, z: a[1] + (b[1] - a[1]) * t, t, edge: f.edge, h: s[2] * k }); }
      const gEdge = new Map(); for (const g of gab.values()) gEdge.set(g.edge, g); const slope = k;
      for (const f of S.faces) { if (gEdge.has(f.edge)) continue; const pts = f.pts.map((p, i) => { const g = gab.get(f.ids[i]); return g ? [g.x, g.z, p[2]] : p; }), e = f.edge, a = P2[e], b = P2[(e + 1) % P2.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, mx = (b[1] - a[1]) / l, mz = -(b[0] - a[0]) / l, q = [mx * slope, mz * slope, -(mx * a[0] + mz * a[1]) * slope - over * slope]; faces.push({ pts, f: (x, z) => q[0] * x + q[1] * z + q[2] }); }
      out = { faces, P2, d, over, drop: over * slope, prof: (e) => { const g = gEdge.get(e.k); return g ? [[0, 0], [e.L * g.t, g.h - over * slope], [e.L, 0]] : null; }, eave: (x, z) => -over * slope, gabled: (k) => gEdge.get(k), at: (x, z) => { for (const f of faces) if (P.inside(x, z, f.pts)) return f.f(x, z); return 0; }, max: B.rh }; }
  }
  if (!out && B.rt !== 5) { const pl = planesFor(B, bx); if (pl) { const faces = []; for (let i = 0; i < pl.length; i++) { let q = P2; const a = pl[i]; for (let j = 0; j < pl.length && q.length > 2; j++) if (j !== i) { const b = pl[j]; q = P.clip(q, a[0] - b[0], a[1] - b[1], b[2] - a[2]); } if (q.length > 2 && Math.abs(P.area(q)) > 0.02) faces.push({ pts: q, f: (x, z) => a[0] * x + a[1] * z + a[2] }); }
      const prof = (e) => { const x0 = e.ax, z0 = e.az, x1 = e.ax + e.dx * e.L, z1 = e.az + e.dz * e.L, ts = [0, 1], A = pl.map(p => p[0] * x0 + p[1] * z0 + p[2]), Z = pl.map(p => p[0] * x1 + p[1] * z1 + p[2]); for (let i = 0; i < pl.length; i++) for (let j = i + 1; j < pl.length; j++) { const u = A[i] - A[j], v = Z[i] - Z[j]; if (u * v < 0) { const t = u / (u - v); if (t > 0.01 && t < 0.99) ts.push(t); } } ts.sort((a, b) => a - b); const o = []; for (const t of ts) { let m = 1e9; for (let i = 0; i < pl.length; i++) m = Math.min(m, A[i] + (Z[i] - A[i]) * t); if (o.length > 1) { const p = o[o.length - 1], q = o[o.length - 2], est = q[1] + (p[1] - q[1]) * (t * e.L - q[0]) / Math.max(1e-4, p[0] - q[0]); if (Math.abs(est - m) < 0.02) o.pop(); } o.push([t * e.L, m]); } return o; };
      out = { faces, P2, d, over, prof, at: (x, z) => evalPlanes(pl, x, z), eave: (x, z) => evalPlanes(pl, x, z), max: B.rh, bx }; } }
  if (!out && B.rt === 5) { const c = P.centroid(poly), rings = 7; out = { dome: true, c, rings, P2: poly, d, over: 0, faces: [], prof: () => null, at: (x, z) => { const D = P.distToRing(x, z, poly), R = Math.max(1, bx.hw), t = Math.max(0, 1 - D / R); return B.rh * Math.sqrt(Math.max(0, 1 - t * t)); }, eave: () => 0, max: B.rh }; }
  return B[key] = out;
}
/** emit roof surface. detail: fascia + soffit */
export function emitRoof(G, B, M, y, mat, trim, detail) {
  G.mat(mat[0], mat[1], B.s8, 0, mat[2]);
  if (M.dome) { const n = B.poly.length, R = M.rings; let prev = B.poly.map(p => [p[0], y, p[1]]); for (let i = 1; i <= R; i++) { const a = i / R * Math.PI / 2, s = Math.cos(a), h = y + Math.sin(a) * B.rh, cur = B.poly.map(p => [M.c[0] + (p[0] - M.c[0]) * s, h, M.c[1] + (p[1] - M.c[1]) * s]); for (let j = 0; j < n; j++) { const k = (j + 1) % n; G.quad(prev[j], prev[k], cur[k], cur[j]); } prev = cur; } return; }
  for (const f of M.faces) { if (!f.tri) f.tri = P.triangulate([f.pts.map(p => [p[0], p[1]])]); G.slope(f.tri, (x, z) => y + f.f(x, z)); }
  if (!detail || !M.over) return;
  const P2 = M.P2, n = P2.length, W = B.poly, th = 0.17; G.mat(K.TRIM, L.wood_planks, B.s8, 0, trim);
  for (let i = 0; i < n; i++) { if (M.d[i] < 0.1) continue; const a = P2[i], b = P2[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l < 0.05) continue; const E = { ax: a[0], az: a[1], dx: (b[0] - a[0]) / l, dz: (b[1] - a[1]) / l, L: l, k: i }; let pr;
    if (M.gabled) { const g = M.gabled(i); pr = g ? [[0, -M.drop], [l * g.t, g.h - M.drop], [l, -M.drop]] : [[0, -M.drop], [l, -M.drop]]; } else pr = M.prof(E);
    for (let j = 0; j + 1 < pr.length; j++) { const [s0, h0] = pr[j], [s1, h1] = pr[j + 1], p0 = [E.ax + E.dx * s0, E.az + E.dz * s0], p1 = [E.ax + E.dx * s1, E.az + E.dz * s1]; G.quad([p0[0], y + h0 - th, p0[1]], [p1[0], y + h1 - th, p1[1]], [p1[0], y + h1 + 0.03, p1[1]], [p0[0], y + h0 + 0.03, p0[1]]);
      const o = M.d[i], ix = E.dz * o, iz = -E.dx * o; if (detail > 1) G.quad([p0[0] + ix, y + h0 - th, p0[1] + iz], [p1[0] + ix, y + h1 - th, p1[1] + iz], [p1[0], y + h1 - th, p1[1]], [p0[0], y + h0 - th, p0[1]]); } }
}
