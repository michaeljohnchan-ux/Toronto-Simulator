// Shared parametric kit for the contemporary towers (files starting with _ are ignored by the landmark loader).
// Geometry uses the vertex format and uber-material of the buildings module, so a whole tower is TWO draw calls (opaque + balcony glass) and matches the city around it.
// Plans are rings [[u,v],...] in metres in the tower's own frame: u = Toronto "east" along the street grid, v = Toronto "south"; `rot` = heading of +u (degrees, x toward z).
import * as THREE from 'three';
import { Geo } from '../modules/buildings/geo.js';
import { K, F, L, FR, GLASS } from '../modules/buildings/consts.js';
import { triangulate, area, offset as off0 } from '../modules/buildings/poly.js';
import { tileMaterial, guardMaterial } from '../modules/buildings/material.js';
export { K, F, L, FR };
export const GRID_ROT = -17;
const GL = Object.fromEntries(GLASS.map((g, i) => [g[0], i])), D2R = Math.PI / 180;
export const rgb = (h) => [h >> 16 & 255, h >> 8 & 255, h & 255];
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

// ---------------------------------------------------------------- plan helpers (all return rings with the interior on the left, map view)
export const fix = (p) => area(p) > 0 ? p : p.slice().reverse();
export const inset = (p, d) => off0(fix(p), -d);
export const outset = (p, d) => off0(fix(p), d);
export const rect = (u0, v0, u1, v1) => fix([[u0, v0], [u1, v0], [u1, v1], [u0, v1]]);
export const crect = (cu, cv, w, d) => rect(cu - w / 2, cv - d / 2, cu + w / 2, cv + d / 2);
export const shift = (p, du, dv) => p.map(([u, v]) => [u + du, v + dv]);
export const turn = (p, deg, c = [0, 0]) => { const a = deg * D2R, s = Math.sin(a), k = Math.cos(a); return p.map(([u, v]) => [c[0] + (u - c[0]) * k - (v - c[1]) * s, c[1] + (u - c[0]) * s + (v - c[1]) * k]); };
export const lerpRing = (a, b, t) => a.map((p, i) => [p[0] + (b[i][0] - p[0]) * t, p[1] + (b[i][1] - p[1]) * t]);
/** round the corners of a ring: r = radius or [r per vertex], n = segments per corner */
export function round(p, r, n = 5) {
  p = fix(p); const out = [], N = p.length;
  p.forEach((b, i) => { const a = p[(i + N - 1) % N], c = p[(i + 1) % N], R = Array.isArray(r) ? r[i] : r; if (!R) return out.push(b);
    const l1 = Math.hypot(a[0] - b[0], a[1] - b[1]), l2 = Math.hypot(c[0] - b[0], c[1] - b[1]), e1 = [(a[0] - b[0]) / l1, (a[1] - b[1]) / l1], e2 = [(c[0] - b[0]) / l2, (c[1] - b[1]) / l2], ang = Math.acos(Math.max(-1, Math.min(1, e1[0] * e2[0] + e1[1] * e2[1])));
    const t = Math.min(R / Math.tan(ang / 2), l1 * 0.49, l2 * 0.49), A = [b[0] + e1[0] * t, b[1] + e1[1] * t], C = [b[0] + e2[0] * t, b[1] + e2[1] * t]; for (let k = 0; k <= n; k++) { const s = k / n, w = [(1 - s) * (1 - s), 2 * s * (1 - s) * 0.93, s * s], W = w[0] + w[1] + w[2]; out.push([(A[0] * w[0] + b[0] * w[1] + C[0] * w[2]) / W, (A[1] * w[0] + b[1] * w[1] + C[1] * w[2]) / W]); } });
  return out;
}
/** resample edges so no segment is longer than `step` */
export function divide(p, step) { const o = []; p.forEach((a, i) => { const b = p[(i + 1) % p.length], n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / step)); for (let k = 0; k < n; k++) o.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]); }); return o; }
/** ring from a polar function r(angle) */
export const polar = (n, f, c = [0, 0]) => fix(Array.from({ length: n }, (_, i) => { const a = i / n * Math.PI * 2, r = f(a); return [c[0] + Math.cos(a) * r, c[1] + Math.sin(a) * r]; }));
export const ellipse = (cu, cv, ru, rv, n = 28) => fix(Array.from({ length: n }, (_, i) => [cu + Math.cos(i / n * Math.PI * 2) * ru, cv + Math.sin(i / n * Math.PI * 2) * rv]));
/** keep the vertices that matter, at most n */
export function simp(p, n) { const q = p.slice(); while (q.length > n) { let b = 0, m = 1e9; for (let i = 0; i < q.length; i++) { const a = q[(i + q.length - 1) % q.length], c = q[(i + 1) % q.length], t = Math.abs((q[i][0] - a[0]) * (c[1] - a[1]) - (q[i][1] - a[1]) * (c[0] - a[0])); if (t < m) { m = t; b = i; } } q.splice(b, 1); } return q; }

// ---------------------------------------------------------------- styles: what a wall cell looks like. fh = storey, bay = module
const st = (kind, o) => ({ kind, bay: 1.5, fh: 3.6, win: [0, 0.26, 1, 1], rgb: 0x9aa0a4, layer: 'metal_panel', fr: 'ALU', gl: 'grey', flags: 0, seed: 40, ...o });
export const S = {
  /** office curtain wall; glass spandrels unless solid:true */
  curtain: (o = {}) => st(K.CURT, { fh: 4, ...o, flags: o.solid ? 0 : F.GLASSSPAN }),
  /** residential window wall with slab edges */
  condo: (o = {}) => st(K.CONDO, { fh: 2.95, bay: 1.35, win: [0, 0.07, 1, 0.94], rgb: 0xc9c9c4, layer: 'concrete', gl: 'bluegreen', fr: 'GREY', flags: F.HOME, ...o }),
  /** residential glass skin without visible slab edges */
  skin: (o = {}) => st(K.CURT, { fh: 2.95, bay: 1.4, win: [0, 0.16, 1, 1], gl: 'blue', ...o, flags: F.GLASSSPAN | F.HOME }),
  punched: (o = {}) => st(K.CASE, { fh: 2.95, bay: 3.2, win: [0.18, 0.24, 0.82, 0.86], rgb: 0xbdb7aa, layer: 'limestone', gl: 'grey', fr: 'GREY', flags: F.HOME, ...o }),
  lobby: (o = {}) => st(K.LOBBY, { fh: 6, bay: 3, win: [0, 0.02, 1, 0.9], rgb: 0x5c5c5a, layer: 'metal_panel', gl: 'clear', fr: 'GREY', ...o }),
  shop: (o = {}) => st(K.SHOP, { fh: 5, bay: 5, win: [0.03, 0.08, 0.97, 0.74], rgb: 0x34373a, layer: 'metal_panel', gl: 'clear', fr: 'BLACK', ...o }),
  louvre: (o = {}) => st(K.LOUVRE, { fh: 4, bay: 3, win: [0.02, 0.04, 0.98, 0.96], rgb: 0x8b9093, ...o }),
  plain: (c = 0xb4b2ab, layer = 'concrete', o = {}) => st(K.PLAIN, { rgb: c, layer, bay: 50, fh: 400, win: [0, 0, 1, 1], ...o }),
};
const col = (c) => Array.isArray(c) ? c : rgb(c);

export class Tower {
  /** lod 0 = near, 1 = far */
  constructor(lod, seed = 1) { this.lod = lod; this.far = lod > 0; this.G = new Geo(4000); this.A = new Geo(1200); this.seed = seed; this.uc = 0; }
  _st(s, G = this.G) { const cs = [s.bay, s.fh]; G.mat(s.kind, L[s.layer] ?? 0, (s.seed + this.seed * 7) & 255, s.flags, col(s.rgb), (FR[s.fr] ?? 3) + 16 * (GL[s.gl] ?? 5)).win(...s.win).csize(cs[0], cs[1]); return G; }
  solid(c, layer = 'metal_panel') { this.G.mat(K.TRIM, L[layer] ?? 10, this.seed * 13 & 255, 0, col(c)).win(0, 0, 1, 1).csize(1, 1); return this.G; }
  edge(a, b) { const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-6; return { ax: a[0], az: a[1], dx: (b[0] - a[0]) / l, dz: (b[1] - a[1]) / l, L: l }; }
  edges(ring) { const p = fix(ring); return p.map((a, i) => this.edge(a, p[(i + 1) % p.length])); }
  /** one wall quad on edge e: s0..s1 along, y0..y1; cells sized to the style's bay and storey */
  panel(s, e, s0, s1, y0, y1, o = 0, extra = {}) {
    const w = s1 - s0, nx = extra.nx ?? Math.max(1, Math.round(w / s.bay)), ny = extra.ny ?? Math.max(1, Math.round((y1 - y0) / s.fh)), c0 = this.uc % 400, r0 = extra.r0 ?? Math.round(Math.max(0, y0) / s.fh) % 200; this.uc += nx;
    this._st(s).csize(w / nx, (y1 - y0) / ny).wall(e, s0, s1, y0, y1, 0, o, s.kind === K.PLAIN ? [0, 0, 1, 1] : [c0, r0, c0 + nx, r0 + ny]);
  }
  /** vertical extrusion. style may be a function (edgeIndex, edge) -> style | null */
  wall(style, ring, y0, y1, { cap, floor, skirt } = {}) {
    const E = this.edges(ring); E.forEach((e, i) => { const s = typeof style === 'function' ? style(i, e) : style; if (s && e.L > 0.02) this.panel(s, e, 0, e.L, y0, y1); if (skirt) this.panel(S.plain(0x77756f), e, 0, e.L, y0 - 3, y0); });
    if (cap) this.cap(ring, y1, cap === true ? undefined : cap); if (floor) this.soffit(ring, y0, floor === true ? undefined : floor); return this;
  }
  /** loft between two rings with the same vertex count (tapers, flares, twists, sails). y0/y1 may be functions (u,v) -> y */
  loft(style, A, B, y0, y1, { rows, skip } = {}) {
    const flip = area(A) <= 0; if (flip) { A = A.slice().reverse(); B = B.slice().reverse(); } const Y = (f, p) => typeof f === 'function' ? f(p[0], p[1]) : f, n = A.length;
    for (let i = 0; i < n; i++) { const j = (i + 1) % n, a = A[i], b = A[j], c = B[j], d = B[i], l = Math.max(Math.hypot(b[0] - a[0], b[1] - a[1]), Math.hypot(c[0] - d[0], c[1] - d[1])); if (l < 0.02 || skip?.(i)) continue; const s = typeof style === 'function' ? style(i) : style; if (!s) continue;
      const ya = Y(y0, a), yb = Y(y0, b), yc = Y(y1, c), yd = Y(y1, d), nx = Math.max(1, Math.round(l / s.bay)), h = Math.max(yc - yb, yd - ya), fr = (y) => y / s.fh, c0 = this.uc % 400; this.uc += nx;
      const G = this._st(s).csize(l / nx, s.fh); G.room(4, 6); const U = [b[0] - a[0], yb - ya, b[1] - a[1]], V = [d[0] - a[0], yd - ya, d[1] - a[1]], W = [c[0] - a[0], yc - ya, c[1] - a[1]]; const D = Math.hypot(...U) < 0.05 ? [W, V] : Math.hypot(...V) < 0.05 ? [U, W] : [U, V];
      let N = [D[0][1] * D[1][2] - D[0][2] * D[1][1], D[0][2] * D[1][0] - D[0][0] * D[1][2], D[0][0] * D[1][1] - D[0][1] * D[1][0]]; const m = Math.hypot(...N) || 1; N = N.map(v => v / m); const pl = s.kind === K.PLAIN || s.kind >= 20;
      const q = [[a, ya, 0], [b, yb, 1], [c, yc, 1], [d, yd, 0]].map(([p, y, k]) => G.v(p[0], y, p[1], N[0], N[1], N[2], k * l, y, pl ? k : c0 + k * nx, pl ? 0 : fr(y) % 500)); G.tri(q[0], q[1], q[2]); G.tri(q[0], q[2], q[3]); }
    return this;
  }
  tri3(s, a, b, c) { const G = this._st(s); G.room(3, 3); const U = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], V = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]; let N = [U[1] * V[2] - U[2] * V[1], U[2] * V[0] - U[0] * V[2], U[0] * V[1] - U[1] * V[0]]; const m = Math.hypot(...N) || 1; N = N.map(v => v / m); let t = [N[2], 0, -N[0]]; const tl = Math.hypot(...t); t = tl < 0.02 ? [1, 0, 0] : t.map(v => v / tl); const bb = [N[1] * t[2] - N[2] * t[1], N[2] * t[0] - N[0] * t[2], N[0] * t[1] - N[1] * t[0]];
    const q = [a, b, c].map(p => { const u = p[0] * t[0] + p[2] * t[2], w = p[0] * bb[0] + p[1] * bb[1] + p[2] * bb[2]; return G.v(...p, ...N, u, w, u / s.bay, w / s.fh); }); G.tri(...q); return this; }
  /** arbitrary quad (a,b,c,d counter-clockwise from outside) in style s */
  quad(s, a, b, c, d) { const w = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), h = Math.hypot(d[0] - a[0], d[1] - a[1], d[2] - a[2]), nx = Math.max(1, Math.round(w / s.bay)), ny = Math.max(1, Math.round(h / s.fh)); this._st(s).csize(w / nx, h / ny).quad(a, b, c, d, 0, a[1], s.kind === K.PLAIN || s.kind >= 20 ? null : [0, 0, nx, ny]); return this; }
  /** flat roof: gravel by default */
  cap(ring, y, { kind = K.GRAVEL, layer = 'roof_gravel', c = 0x8f8d88, holes = [] } = {}) { this.G.mat(kind, L[layer], this.seed * 5 & 255, 0, col(c)).win(0, 0, 1, 1).csize(1, 1).flat(triangulate([fix(ring), ...holes]), y); return this; }
  soffit(ring, y, { c = 0xc9c8c3, holes = [] } = {}) { this.G.mat(K.SOFFIT, L.concrete, 9, 0, col(c)).win(0, 0, 1, 1).csize(1, 1).flat(triangulate([fix(ring), ...holes]), y, true); return this; }
  /** parapet: ring wall rising above the roof with inside face and coping */
  parapet(style, ring, y, h = 1.2, t = 0.35) { this.wall(style, ring, y, y + h); if (this.far) return this; const o = fix(ring), i = inset(o, t), n = o.length; const G = this.solid(style.rgb, style.layer); for (let k = 0; k < n; k++) { const j = (k + 1) % n; G.quad([o[k][0], y + h, o[k][1]], [o[j][0], y + h, o[j][1]], [i[j][0], y + h, i[j][1]], [i[k][0], y + h, i[k][1]]); G.quad([i[j][0], y, i[j][1]], [i[k][0], y, i[k][1]], [i[k][0], y + h, i[k][1]], [i[j][0], y + h, i[j][1]]); } return this; }
  /** roof with parapet, set-back plant room and a few units */
  roof(ring, y, { par = 1.2, style, plant, plantH = 5, c, lamp = true } = {}) {
    if (style && par) this.parapet(style, ring, y, par); this.cap(ring, y + 0.02, c ? { c } : {}); if (plant) { const p = Array.isArray(plant) ? plant : inset(ring, plant.in ?? 5); this.wall(plant.style || S.louvre({ fh: plantH / Math.max(1, Math.round(plantH / 4)) }), p, y, y + plantH); this.cap(p, y + plantH, { c: 0x7f7f7c }); if (!this.far) this.units(p, y + plantH, 3); }
    return this;
  }
  units(ring, y, n = 3) { let cu = 0, cv = 0; for (const p of ring) { cu += p[0]; cv += p[1]; } cu /= ring.length; cv /= ring.length; for (let i = 0; i < n; i++) { const p = ring[Math.floor(i * ring.length / n)], t = 0.45, u = cu + (p[0] - cu) * t, v = cv + (p[1] - cv) * t; this.G.mat(K.UNIT, L.metal_panel, 40 + i * 50, 0, [176, 178, 178]).win(0, 0, 1, 1).csize(3, 1.8).box(u, v, 1, 0, 1.5, 1.1, y, y + 1.8); } return this; }
  lamp(u, v, y) { this.G.mat(K.REDLAMP, 10, (u * 7 & 127), 0, [180, 20, 10]).win(0, 0, 1, 1).csize(1, 1).box(u, v, 1, 0, 0.35, 0.35, y, y + 0.7); return this; }
  box(c, u0, v0, u1, v1, y0, y1, layer = 'metal_panel', skip = 'b') { this.solid(c, layer).box((u0 + u1) / 2, (v0 + v1) / 2, 1, 0, Math.abs(u1 - u0) / 2, Math.abs(v1 - v0) / 2, y0, y1, { skip }); return this; }
  /** oriented box: centre, heading deg, half length, half width */
  obox(c, u, v, deg, hl, hw, y0, y1, layer = 'metal_panel', skip = 'b') { this.solid(c, layer).box(u, v, Math.cos(deg * D2R), Math.sin(deg * D2R), hl, hw, y0, y1, { skip }); return this; }
  strut(c, a, b, w, layer = 'metal_panel') { this.solid(c, layer).strut(a, b, w); return this; }
  column(c, u, v, y0, y1, r = 0.4, layer = 'concrete', n = 10, r1 = r) { this.solid(c, layer).cyl(u, v, y0, y1, r, r1, this.far ? 5 : n, false); return this; }
  columns(c, pts, y0, y1, r, layer) { for (const p of pts) this.column(c, p[0], p[1], y0, y1, r, layer); return this; }

  /** vertical fins standing proud of a wall every `step` metres */
  fins(c, ring, y0, y1, step = 1.5, depth = 0.25, w = 0.08, edgesOnly) {
    if (this.far) return this; const G = this.solid(c, 'metal_brushed'); this.edges(ring).forEach((e, i) => { if (edgesOnly && !edgesOnly(i, e)) return; if (e.L < step * 0.6) return; const n = Math.max(1, Math.round(e.L / step)); for (let k = 0; k <= n; k++) { const s = Math.min(e.L - w / 2, Math.max(w / 2, e.L * k / n)); G.ebox(e, s - w / 2, s + w / 2, y0, y1, 0, depth, 0, 'kbt'); } }); return this;
  }
  /** horizontal bands (spandrel fins, slab reveals) at each y in ys */
  bands(c, ring, ys, h = 0.25, depth = 0.15, layer = 'metal_panel', edgesOnly) { const G = this.solid(c, layer), E = this.edges(ring), o = outset(ring, depth), R = fix(ring); for (const y of ys) for (let i = 0; i < E.length; i++) { if (edgesOnly && !edgesOnly(i, E[i])) continue; const j = (i + 1) % E.length, a = o[i], b = o[j], c1 = R[j], d = R[i]; G.quad([a[0], y, a[1]], [b[0], y, b[1]], [b[0], y + h, b[1]], [a[0], y + h, a[1]]); if (!this.far) { G.quad([a[0], y + h, a[1]], [b[0], y + h, b[1]], [c1[0], y + h, c1[1]], [d[0], y + h, d[1]]); G.quad([d[0], y, d[1]], [c1[0], y, c1[1]], [b[0], y, b[1]], [a[0], y, a[1]]); } } return this; }

  /** continuous balconies round a floor plate. ring: outer ring or (i) -> ring; core: ring of the wall behind (same vertex count = cheap, otherwise triangulated).
   *  o: {y0, fh, n, slab, t, glass (tint), guard ('glass'|'picket'|'solid'|null), gh, every, far: storeys grouped per far step, wall: colour of the far balcony band} */
  balconies(ring, core, o) {
    const { y0, fh = 2.95, n, slab = 0xe4e3de, t = 0.22, glass = [205, 226, 224], guard = 'glass', gh = 1.1, layer = 'concrete', open = 0.93 } = o, at = (i) => fix(typeof ring === 'function' ? ring(i) : ring), dyn = typeof ring === 'function';
    if (this.far) { const g = dyn ? (o.far || 4) : n, band = guard === null ? 0.12 : 0.4; const s = st(K.BALC, { fh, bay: 3, win: [0, band, 1, open], rgb: o.wall ?? (guard === 'glass' ? mix(col(slab), col(glass), 0.55).map(v => v * 0.92) : col(slab)), layer: 'concrete', fr: 'GREY', gl: o.gl || 'grey', flags: F.HOME }); for (let i = 0; i < n; i += g) { const m = Math.min(g, n - i); this.wall(s, simp(at(i + (m >> 1)), o.farN || 28), y0 + i * fh, y0 + (i + m) * fh); } this.cap(simp(at(n - 1), o.farN || 28), y0 + n * fh, { c: slab, layer: 'concrete', kind: K.MEMB }); return this; }
    const C = core && fix(core); let tri = null;
    for (let i = 0; i < n; i++) {
      const y = y0 + i * fh, R = at(i), N = R.length; if (o.skip?.(i)) continue; const same = C && C.length === N; let G = this.solid(slab, layer);
      for (let k = 0; k < N; k++) { const a = R[k], b = R[(k + 1) % N]; if (o.edge && !o.edge(k)) continue; if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.03) continue; G.quad([a[0], y - t, a[1]], [b[0], y - t, b[1]], [b[0], y, b[1]], [a[0], y, a[1]]); if (same) { const c = C[(k + 1) % N], d = C[k]; if (Math.hypot(a[0] - d[0], a[1] - d[1]) + Math.hypot(b[0] - c[0], b[1] - c[1]) < 0.1) continue; G.quad([a[0], y, a[1]], [b[0], y, b[1]], [c[0], y, c[1]], [d[0], y, d[1]]); G.quad([d[0], y - t, d[1]], [c[0], y - t, c[1]], [b[0], y - t, b[1]], [a[0], y - t, a[1]]); } }
      if (!same) { if (dyn || !tri) tri = triangulate(C ? [R, C] : [R]); G.flat(tri, y); G.flat(tri, y - t, true); }
      if (guard && !(o.noGuard?.(i))) for (let k = 0; k < N; k++) { const a = R[k], b = R[(k + 1) % N]; if (o.edge && !o.edge(k)) continue; if (o.guardEdge && !o.guardEdge(k, i)) continue; this.rail(a, b, y, gh, guard, glass, slab, layer); }
    }
    return this;
  }
  rail(a, b, y, h, kind, tint, slab, layer) {
    const e = this.edge(a, b); if (e.L < 0.05) return; if (kind === 'solid') { const G = this.solid(slab, layer); G.wall(e, 0, e.L, y, y + h, 0); G.wall(this.edge(b, a), 0, e.L, y, y + h, 0, -0.12); G.quad([a[0], y + h, a[1]], [b[0], y + h, b[1]], [b[0] + e.dz * 0.12, y + h, b[1] - e.dx * 0.12], [a[0] + e.dz * 0.12, y + h, a[1] - e.dx * 0.12]); return; }
    const A = this.A; A.mat(kind === 'picket' ? K.PICKET : K.GLASSGUARD, 10, 7, 0, col(tint), 0).win(0, 0, 1, 1).csize(e.L, h); A.wall(e, 0, e.L, y, y + h, y, -0.05);
  }
  /** balcony stacks on straight edges: list = [{e:[a,b], s0, s1, d}] repeated for floors ys */
  stacks(list, ys, o = {}) {
    const { slab = 0xd9d8d3, t = 0.2, glass = [205, 226, 224], guard = 'glass', gh = 1.1, layer = 'concrete', fh = 2.95 } = o;
    for (const b of list) { const e = b.e.ax != null ? b.e : this.edge(...b.e), s0 = b.s0 ?? 0, s1 = b.s1 ?? e.L, d = b.d ?? 1.6, P = (s, q) => [e.ax + e.dx * s - e.dz * q, e.az + e.dz * s + e.dx * q];
      if (this.far) { const y0 = ys[0], y1 = ys[ys.length - 1] + fh; this.solid(slab, layer); const s = st(K.BALC, { fh, bay: 3, win: [0, 0.4, 1, 0.93], rgb: mix(col(slab), col(glass), guard === 'glass' ? 0.5 : 0).map(v => v * 0.94), layer: 'concrete', gl: o.gl || 'grey', flags: F.HOME }); this.panel(s, e, s0, s1, y0, y1, d * 0.5); continue; }
      for (let i = 0; i < ys.length; i++) { if (b.skip?.(i)) continue; const y = ys[i], G = this.solid(slab, layer); G.ebox(e, s0, s1, y - t, y, 0, d, 0, 'k'); if (guard) { this.rail(P(s0, d), P(s1, d), y, gh, guard, glass, slab, layer); if (!b.open) { this.rail(P(s0, 0), P(s0, d), y, gh, guard, glass, slab, layer); this.rail(P(s1, d), P(s1, 0), y, gh, guard, glass, slab, layer); } } } }
    return this;
  }
  /** entrance canopy projecting from an edge */
  canopy(e, s0, s1, y, d = 3, c = 0x3a3c3e, h = 0.35) { this.solid(c, 'metal_panel').ebox(e, s0, s1, y, y + h, 0, d, 0, 'kb'); if (!this.far) { this.G.mat(K.LAMP, 10, 3, 0, [255, 230, 190]); const G = this.G; const n = Math.max(1, Math.round((s1 - s0) / 3)); this.solid(c); G.quad(...[[s0, 0], [s1, 0], [s1, d], [s0, d]].map(([s, q]) => [e.ax + e.dx * s - e.dz * q, y, e.az + e.dz * s + e.dx * q])); G.mat(K.LAMP, 10, 3, 0, [255, 230, 190]); for (let i = 0; i < n; i++) { const s = s0 + (i + 0.5) * (s1 - s0) / n; G.quad(...[[s - 0.15, d * 0.4], [s + 0.15, d * 0.4], [s + 0.15, d * 0.4 + 0.3], [s - 0.15, d * 0.4 + 0.3]].map(([a, q]) => [e.ax + e.dx * a - e.dz * q, y - 0.01, e.az + e.dz * a + e.dx * q])); } } return this; }
  /** diamond-faceted curtain wall between plan points a -> b: lattice points alternate in and out by amp */
  facets(style, a, b, y0, y1, { du = 7.5, dy = 19, amp = 0.5, phase = 0 } = {}) {
    const e = this.edge(a, b), nx = Math.max(2, Math.round(e.L / du)), ny = Math.max(2, Math.round((y1 - y0) / dy)), G = this._st(style), w = e.L / nx, h = (y1 - y0) / ny, c0 = this.uc % 300, cu = w / style.bay; this.uc += Math.ceil(cu * nx); G.csize(style.bay, style.fh);
    const P = (i, j) => { const o = i === 0 || i === nx ? 0 : ((i + j + phase) % 2 ? amp : -amp), s = i * w; return [e.ax + e.dx * s - e.dz * o, y0 + j * h, e.az + e.dz * s + e.dx * o, c0 + i * cu, (y0 + j * h) / style.fh, s]; };
    const T3 = (p, q, r) => { G.room(3, 3); const U = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], V = [r[0] - p[0], r[1] - p[1], r[2] - p[2]], N = [U[1] * V[2] - U[2] * V[1], U[2] * V[0] - U[0] * V[2], U[0] * V[1] - U[1] * V[0]], m = Math.hypot(...N) || 1; G.tri(...[p, q, r].map(k => G.v(k[0], k[1], k[2], N[0] / m, N[1] / m, N[2] / m, k[5], k[1], k[3], k[4]))); };
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const A = P(i, j), B = P(i + 1, j), C = P(i + 1, j + 1), D = P(i, j + 1); if ((i + j + phase) % 2) { T3(A, B, D); T3(B, C, D); } else { T3(A, B, C); T3(A, C, D); } }
    return this;
  }
  /** podium: shopfront storey, upper wall, parapet roof, two bands */
  podium(P, h, { up, c = 0xb9bcbb, layer = 'metal_panel', gf = 5.5, shop } = {}) { this.wall(shop || S.shop({ fh: gf, bay: 5.6 }), P, 0, gf, { skirt: true }).wall(up || S.curtain({ fh: 4.4, bay: 1.6, gl: 'grey' }), P, gf, h).roof(P, h, { style: S.plain(c, layer) }).bands(c, P, [gf - 0.3, h - 0.3], 0.6, 0.35, layer); return this; }
  /** plain condominium shaft: window wall behind wrap-round balconies, louvred plant floors on top. o: y0, h, d (balcony depth), wall, plus balconies() options */
  shaft(P, o) { const fh = o.fh || 2.95, top = o.top ?? 7, n = Math.floor((o.h - top - o.y0) / fh), core = o.d ? inset(P, o.d) : P, y1 = o.y0 + n * fh; if (!this.far || !o.d) this.wall(o.wall || S.condo({ fh }), core, o.y0, y1); if (o.d) this.balconies(o.ring || P, core, { ...o, wall: o.farWall, y0: o.y0 + fh, fh, n: n - 1 }); else this.cap(P, y1); this.wall(o.mech || S.louvre({ rgb: o.mc ?? 0x9ba0a2, fh: top / 2 }), inset(P, o.mi ?? 2.5), y1, o.h, { cap: {} }); let u = 0, v = 0; for (const p of P) { u += p[0] / P.length; v += p[1] / P.length; } this.lamp(u, v, o.h); return this; }
  tris() { return [this.G.ni / 3, this.A.ni / 3]; }
}

// ---------------------------------------------------------------- meshes + landmark definition
let MATS = null;
function mats(ctx) { return MATS ||= { op: tileMaterial(ctx), gd: guardMaterial(ctx) }; }
function mesh(g, mat, rot, cast) {
  const f = g.finish(), a = rot * D2R, c = Math.cos(a), s = Math.sin(a), p = f.pos, n = f.nor, R = Math.round; for (let i = 0; i < p.length; i += 3) { const u = p[i], v = p[i + 2]; p[i] = u * c - v * s; p[i + 2] = u * s + v * c; } for (let i = 0; i < n.length; i += 4) { const u = n[i], v = n[i + 2]; n[i] = R(u * c - v * s); n[i + 2] = R(u * s + v * c); }
  const q = new THREE.BufferGeometry(), A = (k, d, m, z) => q.setAttribute(k, new THREE.BufferAttribute(d, m, z)); A('position', p, 3); A('normal', n, 4, true); A('uv', f.uv, 2); A('aCell', f.cell, 2); A('aSize', f.size, 2); A('aWin', f.win, 4, true); A('aKind', f.knd, 4); A('aCol', f.clr, 4, true); q.setIndex(new THREE.BufferAttribute(f.idx, 1));
  const m = new THREE.Mesh(q, mat); m.castShadow = cast; m.receiveShadow = true; return m;
}
/** d: {id, name, x, z, g (ground y), rot, foot: ring | [rings] (local; hides generic buildings), solid: [[ring, height]...], near, info, make(T, lib, ctx), extra?(lib, ctx, group, far)} */
export function tower(d) {
  const rot = d.rot ?? GRID_ROT, a = rot * D2R, c = Math.cos(a), s = Math.sin(a), W = (r) => r.map(([u, v]) => [d.x + u * c - v * s, d.z + u * s + v * c]), rings = typeof d.foot[0][0] === 'number' ? [d.foot] : d.foot, g = d.g ?? 5;
  const build = (lod) => (lib, ctx) => { const T = new Tower(lod, d.seed ?? (d.id.length * 31 + d.id.charCodeAt(0)) % 97); d.make(T, lib, ctx); const G = new THREE.Group(), M = mats(ctx); G.name = d.id; if (T.G.ni) G.add(mesh(T.G, M.op, rot, true)); if (T.A.ni && !lod) { const m = mesh(T.A, M.gd, rot, false); m.renderOrder = 2; G.add(m); } if (d.extra) { const h = new THREE.Group(); h.rotation.y = -a; G.add(h); d.extra(lib, ctx, h, lod > 0); } if (ctx.params?.has('lmdebug')) console.warn(`${d.id} lod${lod} opaque ${T.tris()[0]} guard ${T.tris()[1]}`); return G; };
  return { id: d.id, name: d.name, x: d.x, z: d.z, ...(d.y != null ? { y: d.y } : {}), near: d.near ?? 480, far: 40000, hide: { building: rings.map(W), tree: rings.map(W), sign: rings.map(W), ...(d.hide || {}) }, info: d.info, solids: (d.solid || rings.map(r => [r, 20])).map(([r, h, h0]) => ({ poly: W(r), y0: h0 != null ? g + h0 : -5, y1: g + h })), floors: d.floors?.map(([r, y]) => ({ poly: W(r), y: g + y })), build: build(0), buildFar: build(1), W, _make: d.make };
}
