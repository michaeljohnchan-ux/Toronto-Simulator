// Polygon toolbox for the buildings worker. Rings are flat arrays [x0,z0,x1,z1,...] or [[x,z],...] as noted.
// Orientation used everywhere: interior on the LEFT when walking the ring on a map (x right, z down). Outward normal of edge d = (-dz, dx).
import earcut from 'earcut';

/** >0 when the ring has its interior on the left (map view, z down). */
export function area(p) { let s = 0; for (let i = 0, n = p.length; i < n; i++) { const a = p[i], b = p[(i + 1) % n]; s += a[1] * b[0] - a[0] * b[1]; } return s / 2; }
export function centroid(p) { let x = 0, z = 0; for (const q of p) { x += q[0]; z += q[1]; } return [x / p.length, z / p.length]; }
export function inside(x, z, p) { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i][1] > z) !== (p[j][1] > z) && x < (p[j][0] - p[i][0]) * (z - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) c = !c; return c; }
export function distToRing(x, z, p) { let m = 1e9; for (let i = 0, n = p.length; i < n; i++) { const a = p[i], b = p[(i + 1) % n], dx = b[0] - a[0], dz = b[1] - a[1], l = dx * dx + dz * dz || 1e-9, t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / l)), ex = a[0] + dx * t - x, ez = a[1] + dz * t - z; m = Math.min(m, ex * ex + ez * ez); } return Math.sqrt(m); }

/** drop duplicate / collinear points. tol = max deviation in metres */
export function clean(p, tol = 0.04) {
  let q = p.filter((a, i) => { const b = p[(i + 1) % p.length]; return Math.hypot(a[0] - b[0], a[1] - b[1]) > 0.03; }), go = true;
  while (go && q.length > 3) { go = false;
    for (let i = 0; i < q.length && q.length > 3; i++) { const a = q[(i + q.length - 1) % q.length], b = q[i], c = q[(i + 1) % q.length], dx = c[0] - a[0], dz = c[1] - a[1], l = Math.hypot(dx, dz);
      const d = l < 1e-6 ? 0 : Math.abs((b[0] - a[0]) * dz - (b[1] - a[1]) * dx) / l; if (d < tol) { q.splice(i, 1); i--; go = true; } } }
  return q;
}
/** Visvalingam-ish simplification to at most n points or area threshold */
export function simplify(p, minArea, maxN = 1e9) {
  const q = p.slice(); while (q.length > 4) { let b = -1, ba = 1e9; for (let i = 0; i < q.length; i++) { const a = q[(i + q.length - 1) % q.length], c = q[(i + 1) % q.length], t = Math.abs((q[i][0] - a[0]) * (c[1] - a[1]) - (q[i][1] - a[1]) * (c[0] - a[0])) / 2; if (t < ba) { ba = t; b = i; } } if (ba > minArea && q.length <= maxN) break; q.splice(b, 1); } return q;
}
/** oriented box along direction (ux,uz): {ux,uz, cx,cz, hl (half extent along u), hw (half across)} */
export function box(p, ux, uz) { let a = 1e9, b = -1e9, c = 1e9, d = -1e9; for (const q of p) { const s = q[0] * ux + q[1] * uz, t = -q[0] * uz + q[1] * ux; a = Math.min(a, s); b = Math.max(b, s); c = Math.min(c, t); d = Math.max(d, t); } const s = (a + b) / 2, t = (c + d) / 2; return { ux, uz, cx: s * ux - t * uz, cz: s * uz + t * ux, hl: (b - a) / 2, hw: (d - c) / 2 }; }
/** minimum-area box over edge directions; longest axis first */
export function minBox(p) { let best = null; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l < 0.5) continue; const o = box(p, (b[0] - a[0]) / l, (b[1] - a[1]) / l); if (!best || o.hl * o.hw < best.hl * best.hw - 1e-6) best = o; }
  if (!best) best = box(p, 1, 0); if (best.hw > best.hl) best = { ux: -best.uz, uz: best.ux, cx: best.cx, cz: best.cz, hl: best.hw, hw: best.hl }; return best; }
/** offset each edge OUTWARD by d[i] (or a constant); miter joints, limited. Same vertex count. */
export function offset(p, d) {
  const n = p.length, L = [], D = (i) => typeof d === 'number' ? d : d[i];
  for (let i = 0; i < n; i++) { const a = p[i], b = p[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-9, dx = (b[0] - a[0]) / l, dz = (b[1] - a[1]) / l; L.push([dx, dz, a[0] - dz * D(i), a[1] + dx * D(i)]); }
  return p.map((v, i) => { const A = L[(i + n - 1) % n], B = L[i], cr = A[0] * B[1] - A[1] * B[0];
    if (Math.abs(cr) < 0.05) return [B[2], B[3]]; const t = ((B[2] - A[2]) * B[1] - (B[3] - A[3]) * B[0]) / cr; let x = A[2] + A[0] * t, z = A[3] + A[1] * t; const m = Math.hypot(x - v[0], z - v[1]), lim = 3 * Math.max(Math.abs(D(i)), Math.abs(D((i + n - 1) % n))) + 1e-6; if (m > lim) { x = v[0] + (x - v[0]) * lim / m; z = v[1] + (z - v[1]) * lim / m; } return [x, z]; });
}
/** triangulate rings [outer, hole...] -> [allPoints, triples] with triples wound so that the face looks UP (+y) */
export function triangulate(rings) {
  const pts = [], flat = [], holes = []; rings.forEach((r, k) => { if (k) holes.push(pts.length); for (const q of r) { pts.push(q); flat.push(q[0], q[1]); } });
  const t = earcut(flat, holes); for (let i = 0; i < t.length; i += 3) { const a = pts[t[i]], b = pts[t[i + 1]], c = pts[t[i + 2]]; if ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) > 0) { const s = t[i + 1]; t[i + 1] = t[i + 2]; t[i + 2] = s; } }
  return [pts, t];
}
/** Sutherland-Hodgman: keep the part of polygon where nx*x+nz*z <= c */
export function clip(p, nx, nz, c) { const o = []; for (let i = 0, n = p.length; i < n; i++) { const a = p[i], b = p[(i + 1) % n], da = nx * a[0] + nz * a[1] - c, db = nx * b[0] + nz * b[1] - c; if (da <= 0) o.push(a); if ((da < 0 && db > 0) || (da > 0 && db < 0)) { const t = da / (da - db); o.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); } } return o; }

/** Straight skeleton of a simple polygon (interior-left orientation). Returns {faces:[{edge, pts:[[x,z,t],...]}], tmax} or null when the result does not validate. */
export function skeleton(P) { let r = skel(P); for (let k = 1; !r && k < 4; k++) r = skel(P.map((q, i) => [q[0] + Math.sin(i * 12.9898 * k + k) * 0.004 * k, q[1] + Math.sin(i * 78.233 * k + 2 * k) * 0.004 * k])); return r; }
function skel(P) {
  const n = P.length; if (n < 3 || n > 60) return null;
  const E = []; for (let i = 0; i < n; i++) { const a = P[i], b = P[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l < 1e-3) return null; const dx = (b[0] - a[0]) / l, dz = (b[1] - a[1]) / l; E.push({ dx, dz, mx: dz, mz: -dx, c: dz * a[0] - dx * a[1] }); }
  const nodes = [], node = (x, z, t) => { for (let i = 0; i < nodes.length; i++) { const q = nodes[i]; if (Math.abs(q[0] - x) < 2e-3 && Math.abs(q[1] - z) < 2e-3) return i; } nodes.push([x, z, t]); return nodes.length - 1; };
  const arcs = [];
  const mk = (a, b, x, z, t, nd) => { const A = E[a], B = E[b], cr = A.mx * B.mz - A.mz * B.mx; let vx, vz; if (Math.abs(cr) < 1e-4) { if (A.mx * B.mx + A.mz * B.mz < 0) { vx = vz = 0; } else { vx = A.mx; vz = A.mz; } } else { vx = (B.mz - A.mz) / cr; vz = (A.mx - B.mx) / cr; }
    return { a, b, x, z, t, vx, vz, nd, reflex: A.dx * B.dz - A.dz * B.dx > 1e-6 }; };
  const at = (v, t) => [v.x + v.vx * (t - v.t), v.z + v.vz * (t - v.t)];
  let loops = [P.map((p, i) => mk((i + n - 1) % n, i, p[0], p[1], 0, node(p[0], p[1], 0)))], T = 0, tmax = 0;
  const end = (v, nd) => { if (v.nd !== nd) arcs.push([v.nd, nd, v.a, v.b]); };
  for (let guard = 0; loops.length && guard < 400; guard++) {
    let best = 1e9, ev = null;
    for (const L of loops) for (let i = 0; i < L.length; i++) {
      const v = L[i], w = L[(i + 1) % L.length], e = E[v.b], p = at(v, T), q = at(w, T), s = (q[0] - p[0]) * e.dx + (q[1] - p[1]) * e.dz, r = (w.vx - v.vx) * e.dx + (w.vz - v.vz) * e.dz;
      if (r < -1e-9) { const t = T + Math.max(0, s) / -r; if (t < best - 1e-7) { best = t; ev = { L, i, k: 0 }; } } else if (s < 1e-5 && L.length > 2 && T < best) { best = T; ev = { L, i, k: 0 }; }
      if (v.reflex) for (let j = 0; j < L.length; j++) { const a = L[j], b = L[(j + 1) % L.length]; if (a === v || b === v) continue; const f = E[a.b], den = f.mx * v.vx + f.mz * v.vz - 1; if (den > -1e-9) continue;
        const t = v.t + (f.c + v.t - f.mx * v.x - f.mz * v.z) / den; if (t < T - 1e-6 || t >= best - 1e-7) continue; const x = at(v, t), y0 = at(a, t), y1 = at(b, t), s0 = (x[0] - y0[0]) * f.dx + (x[1] - y0[1]) * f.dz, s1 = (y1[0] - x[0]) * f.dx + (y1[1] - x[1]) * f.dz; if (s0 < -1e-4 || s1 < -1e-4) continue; best = Math.max(t, T); ev = { L, i, j, k: 1 }; }
    }
    if (!ev) return null; T = best; if (T > tmax) tmax = T; const L = ev.L; loops = loops.filter(l => l !== L); const out = [];
    if (ev.k === 0) { const v = L[ev.i], k = (ev.i + 1) % L.length, w = L[k], p = at(v, T), q = at(w, T), nd = node((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, T), N = nodes[nd]; end(v, nd); end(w, nd); const u = mk(v.a, w.b, N[0], N[1], T, nd); const R = L.slice(); R[ev.i] = u; R.splice(k, 1); out.push(R); }
    else { const v = L[ev.i], p = at(v, T), nd = node(p[0], p[1], T), N = nodes[nd], e = L[ev.j].b; end(v, nd); const m = L.length, r1 = [mk(v.a, e, N[0], N[1], T, nd)], r2 = [mk(e, v.b, N[0], N[1], T, nd)]; for (let k = (ev.j + 1) % m; k !== ev.i; k = (k + 1) % m) r1.push(L[k]); for (let k = (ev.i + 1) % m; k !== (ev.j + 1) % m; k = (k + 1) % m) r2.push(L[k]); out.push(r1, r2); }
    for (const R of out) { if (R.length > 2) { loops.push(R); continue; } if (R.length === 2) { const [v, w] = R, p = at(v, T), q = at(w, T), a = node(p[0], p[1], T), b = node(q[0], q[1], T); end(v, a); end(w, b); if (a !== b) arcs.push([a, b, v.a, v.b]); } }
  }
  if (loops.length) return null;
  const faces = []; let sum = 0;
  for (let e = 0; e < n; e++) {
    const mine = arcs.filter(a => a[2] === e || a[3] === e), s = node(P[e][0], P[e][1], 0); let cur = node(P[(e + 1) % n][0], P[(e + 1) % n][1], 0); const path = [s, cur]; const used = new Set();
    for (let g = 0; g < 200 && cur !== s; g++) { let k = -1; for (let i = 0; i < mine.length; i++) if (!used.has(i) && (mine[i][0] === cur || mine[i][1] === cur)) { k = i; break; } if (k < 0) return null; used.add(k); cur = mine[k][0] === cur ? mine[k][1] : mine[k][0]; if (cur !== s) path.push(cur); }
    const pts = path.map(i => nodes[i]), A = area(pts); if (A < -0.02) return null; sum += A; faces.push({ edge: e, ids: path, pts: pts.map(q => q.slice()) });
  }
  const A = area(P); if (Math.abs(sum - A) > 0.02 * A + 0.05) return null;
  return { faces, tmax };
}
/** is x,z within the width of one of the streets [ax, az, bx, bz, half width] */
export function onStreet(U, x, z) { for (const [ax, az, bx, bz, hw] of U) { const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))), px = ax + dx * t - x, pz = az + dz * t - z; if (px * px + pz * pz < hw * hw - 1e-6) return true; } return false; }
