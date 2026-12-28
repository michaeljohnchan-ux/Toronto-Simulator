/* Turns one ground tile (arcs with left/right surface labels, see pipeline/build_ground_tiles.py encode()) into a draped, indexed mesh.
   Every label's loops are cut by the terrain grid with an exact half-plane splitter, triangulated per cell, lifted onto the terrain; curb faces, sea walls, tile skirts and rails are added.
   The index buffer is sorted by 8 m cell so the main thread can answer surfaceY / classAt from it. */
import earcut from 'earcut';
import { between, wallAt, HALF } from '../../core/height.js';
import { chunk } from '../../core/chunk.js';
const BED = 0, ROAD = 1, JUNCTION = 2, LANE = 3, SERVICE = 4, DRIVEWAY = 5, LOT = 6, STALL = 7, SIDEWALK = 8, CURB = 10, MEDIAN = 11, PLAZA = 12, TRACK = 24, CROSSWALK = 25, BIKE = 26, APRON = 27, PLATFORM = 29, RAIL = 31, TIES = 32, TRACKROW = 36, FACE = 39;
const LOW = new Uint8Array(64), HIGH = new Uint8Array(64), DRV = new Uint8Array(64), HARD = new Uint8Array(64);
for (const c of [ROAD, JUNCTION, TRACK, CROSSWALK]) LOW[c] = 1; for (const c of [SIDEWALK, CURB, MEDIAN, PLATFORM, TRACKROW]) HIGH[c] = 1; for (const c of [APRON, SERVICE, LANE, DRIVEWAY, LOT, STALL]) DRV[c] = 1;
for (const c of [ROAD, JUNCTION, LANE, SERVICE, LOT, SIDEWALK, 9, CURB, MEDIAN, PLAZA, TRACK, 30, PLATFORM, 35, 38]) HARD[c] = 1;
const CA = Math.cos(-17 * Math.PI / 180), SA = Math.sin(-17 * Math.PI / 180);   // street grid: "north" = (SA, -CA)

onmessage = (e) => { try { const r = build(e.data); postMessage(r, r.transfer); } catch (err) { postMessage({ id: e.data.id, error: err.stack || String(err) }); } };

/** Flat colours: curb strips and rails, 15 cm wide, go to the end of their cell as a range of their own, which is left out where they are thinner than a pixel */
function hairs(c, mat) {
  const { idx, cells } = c, D = [], small = (i) => { const m = mat[idx[i]] & 255; return m === CURB || m === RAIL; };
  for (let i = 0; i < cells.length; i += 8) { const a = cells[i], n = cells[i + 1], late = []; let w = a; for (let j = a; j < a + n; j += 3) { if (small(j)) late.push(idx[j], idx[j + 1], idx[j + 2]); else { idx[w] = idx[j]; idx[w + 1] = idx[j + 1]; idx[w + 2] = idx[j + 2]; w += 3; } } idx.set(late, w); cells[i + 1] = w - a; if (late.length) D.push(w, late.length, ...cells.subarray(i + 2, i + 8)); }
  return new Float64Array(D);
}
function build({ id, pack, tx, tz, lod, terrain, refBase, excl, flat }) {
  const Q = 32, W = 1024 * Q, CELL = (lod ? 64 : 8) * Q, p = pack, T = terrain, wx = tx * 1024, wz = tz * 1024;
  const H = (x, z) => between(T.h, T.w, T.n, T.n, x / T.step, z / T.step);
  // the mesh bends on an 8 m grid; where the 4 m terrain is far from that (a pit, a wall, an embankment beside a street) the cell is cut into four, so that the drop stays where it is and does not pull the pavement down with it
  const RF = new Uint8Array(16384), RB = new Uint8Array(16384), HQ = 4 * Q, fine = (x, z) => RF[cellOf(x, z)], WB = !lod && T.step === 4 ? T.w : null, WA = WB && WB.c;
  /** where a line p + t d (metres, t 0..1) bends at a wall: the borders of the terrain cells and their diagonals, and the foot and the top of the wall */
  const wallCuts = (x0, z0, dx, dz, out) => {
    if (!WA) return; const c = [0, 1]; for (const [u, d] of [[x0, dx], [z0, dz], [x0 - z0, dx - dz]]) if (Math.abs(d) > 1e-3) for (let g = Math.ceil(Math.min(u, u + d) / 4) * 4; g < Math.max(u, u + d); g += 4) c.push((g - u) / d); c.sort((a, b) => a - b);
    for (let q = 0; q + 1 < c.length; q++) { const a = c[q], b = c[q + 1], m = (a + b) / 2, i = Math.min(255, Math.max(0, x0 + dx * m >> 2)), j = Math.min(255, Math.max(0, z0 + dz * m >> 2)), k = j * 257 + i; if (b - a < 1e-6 || !WA[k]) continue;
      const f = (t) => { let u = (x0 + dx * t) / 4 - i, v = (z0 + dz * t) / 4 - j; if ((x0 + dx * m) - (z0 + dz * m) > 4 * (i - j)) { if (u < v) u = v; } else if (u > v) v = u; return wallAt(WB, 257, k, u, v); }, A = f(a), B = f(b); if (a > 1e-6) out.push(a); if (b < 1 - 1e-6) out.push(b); for (const l of [-HALF, HALF]) if ((A < l) !== (B < l)) out.push(a + (b - a) * (l - A) / (B - A)); } };
  if (!lod && T.step === 4 && T.n === 257) {
    const h = T.h, e3 = (a, b, m) => Math.abs((h[a] + h[b]) / 2 - h[m]) > .18; for (let j = 0; j < 128; j++) for (let i = 0; i < 128; i++) { const k = j * 514 + i * 2; if (e3(k, k + 2, k + 1) || e3(k, k + 514, k + 257) || e3(k + 2, k + 516, k + 259) || e3(k + 514, k + 516, k + 515) || e3(k, k + 516, k + 258)) RF[j * 128 + i] = 1; if (WA && (WA[k] || WA[k + 1] || WA[k + 257] || WA[k + 258])) RF[j * 128 + i] = 1; }
    for (let j = 0; j < 128; j++) for (let i = 0; i < 128; i++) if (RF[j * 128 + i]) for (const [a, b] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) if (i + a >= 0 && i + a < 128 && j + b >= 0 && j + b < 128) RB[(j + b) * 128 + i + a] = 1; }
  // --- decode
  const F = Q / p.meta.q, SA_ = p.meta.sa, SB_ = p.meta.sb;   // see encode(): zigzag deltas in the street-aligned frame
  const NA = p.an.length, N = p.xl.length; let X = new Int32Array(N), Z = new Int32Array(N), st = new Uint32Array(NA + 1); const NL = p.lc.length;
  for (let i = 0, x = 0, z = 0; i < N; i++) { const a = p.xl[i] | p.xh[i] << 8, b = p.zl[i] | p.zh[i] << 8; let u = (a >> 1) ^ -(a & 1), v = (b >> 1) ^ -(b & 1); u -= Math.floor(v * SA_ + .5); v -= Math.floor(u * SB_ + .5); u -= Math.floor(v * SA_ + .5); x += u; z += v; X[i] = x * F; Z[i] = z * F; }
  for (let i = 0; i < NA; i++) st[i + 1] = st[i] + p.an[i];
  const key = (i) => X[i] * 65536 + Z[i], cls = (l) => l === 65535 ? 63 : p.lc[l];
  // a dropped curb rises again .6 m past the driveway or ramp: long curb edges get a vertex there (both sides share the arc, so nothing opens up)
  if (!lod) {
    const D = new Set(), hi = (l) => l !== 65535 && HIGH[p.lc[l]]; for (let a = 0; a < NA; a++) if ([p.al[a], p.ar[a]].some(l => l !== 65535 && DRV[p.lc[l]])) for (let i = st[a]; i < st[a + 1]; i++) D.add(key(i));
    const x2 = [], z2 = [], s2 = new Uint32Array(NA + 1), G = .95 * Q; for (let a = 0; a < NA; a++) { const L = p.al[a], R = p.ar[a], on = hi(L) !== hi(R) && ![L, R].some(l => l === 65535 || DRV[p.lc[l]]), i1 = st[a + 1] - 1;
      for (let i = st[a]; i <= i1; i++) { x2.push(X[i]); z2.push(Z[i]); if (!on || i === i1) continue; const dx = X[i + 1] - X[i], dz = Z[i + 1] - Z[i], l = Math.hypot(dx, dz); if (l < 2.6 * G) continue; if (D.has(key(i))) { x2.push(Math.round(X[i] + dx * G / l)); z2.push(Math.round(Z[i] + dz * G / l)); } if (D.has(key(i + 1))) { x2.push(Math.round(X[i + 1] - dx * G / l)); z2.push(Math.round(Z[i + 1] - dz * G / l)); } }
      s2[a + 1] = x2.length; }
    X = Int32Array.from(x2); Z = Int32Array.from(z2); st = s2;
  }
  // vertex state bits: 1 road level, 2 raised, 4 drivable cut, 8 hard edge at water, 16 water, 32 soft land
  const S = new Map(); for (let a = 0; a < NA; a++) for (const l of [p.al[a], p.ar[a]]) { if (l === 65535) continue; const c = p.lc[l]; let b = LOW[c] || (c === BIKE && p.lv[l] === 1) ? 1 : HIGH[c] ? 2 : c === BED ? 16 : 32; if (DRV[c]) b |= 4; if (HARD[c]) b |= 8; if ((c === ROAD || c === JUNCTION) && p.lv[l]) b |= 64; for (let i = st[a]; i < st[a + 1]; i++) { const k = key(i); S.set(k, (S.get(k) | 0) | b); } }
  const kind = new Uint8Array(NL); for (let l = 0; l < NL; l++) { const c = p.lc[l]; kind[l] = c === BED ? 3 : LOW[c] || (c === BIKE && p.lv[l] === 1) ? 0 : HIGH[c] ? 1 : 2; }
  const inner = (l) => lod ? (kind[l] === 3 ? -2 : .08) : kind[l] === 1 ? .15 : kind[l] === 3 ? -2 : 0;
  const off = (l, b, i = -1) => { const k = kind[l]; if (ramp[l] && i >= 0) return rampY(l, X[i] / Q, Z[i] / Q); if (k === 3) return p.lv[l] ? -1.4 : (b & 8) ? -2.2 : -.75; if (lod) return .08; if (k === 0) return 0; if (k === 1) return (b & 1) && (b & 4) ? .02 : .15; return (b & 1) ? ((b & 68) ? .015 : .15) : (b & 2) ? .15 : 0; };
  // --- output
  let cap = 60000, nv = 0, pos = new Float32Array(cap * 3), nrm = new Int8Array(cap * 4), sta = new Float32Array(cap * 2), mat = new Uint32Array(cap); let tri = new Uint32Array(300000), tc = new Uint16Array(100000), nt = 0;
  const need = () => { if (nv + 8 < cap) return; cap *= 2; const g = (A, n, C) => { const b = new C(cap * n); b.set(A); return b; }; pos = g(pos, 3, Float32Array); nrm = g(nrm, 4, Int8Array); sta = g(sta, 2, Float32Array); mat = g(mat, 1, Uint32Array); };
  const face = (a, b, c, cell) => { if (nt * 3 + 3 > tri.length) { const t = new Uint32Array(tri.length * 2); t.set(tri); tri = t; const u = new Uint16Array(tc.length * 2); u.set(tc); tc = u; } tri[nt * 3] = a; tri[nt * 3 + 1] = b; tri[nt * 3 + 2] = c; tc[nt++] = cell; };
  const vert = (x, y, z, nx, ny, nz, s, t, m) => { need(); const i = nv++; pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z; nrm[i * 4] = nx * 127; nrm[i * 4 + 1] = ny * 127; nrm[i * 4 + 2] = nz * 127; sta[i * 2] = s; sta[i * 2 + 1] = t; mat[i] = m; return i; };
  const cellOf = (x, z) => Math.min(127, Math.max(0, x >> 3)) + 128 * Math.min(127, Math.max(0, z >> 3));
  const yAt = (l, x, z, o) => { const h = H(x, z); if (ramp[l]) return h + rampY(l, x, z); if (kind[l] !== 3) return h + o; const y = h + o; return h < 1.3 ? Math.min(y, o < -1.9 ? -1.8 : -.9) : y; };
  // --- reference lines
  const RN = p.rn ? p.rn.length : 0, rs = [], rX = p.rx ? new Float64Array(p.rx.length >> 1) : null, rZ = rX && new Float64Array(rX.length), rL = rX && new Float64Array(rX.length), r0 = new Uint32Array(RN + 1);
  if (RN) { let x = 0, z = 0; const sx = (v) => ((v + 32768) & 65535) - 32768; for (let i = 0; i < rX.length; i++) { const n = rX.length; x = sx(x + (p.rx[i] | p.rx[i + n] << 8)); z = sx(z + (p.rz[i] | p.rz[i + n] << 8)); rX[i] = x / 16; rZ[i] = z / 16; } for (let r = 0; r < RN; r++) { r0[r + 1] = r0[r] + p.rn[r]; let L = p.rs[r] / 16; for (let i = r0[r]; i < r0[r + 1]; i++) { if (i > r0[r]) L += Math.hypot(rX[i] - rX[i - 1], rZ[i] - rZ[i - 1]); rL[i] = L; } } }
  const out2 = [0, 0];
  const proj = (r, x, z) => {     // arc length s and signed offset t (right of travel +), ends extended
    if (r < 0) { const a = x + wx, b = z + wz; out2[0] = a * SA - b * CA; out2[1] = a * CA + b * SA; return; }
    let best = 1e18, a = r0[r], e = r0[r + 1] - 1; for (let i = a; i < e; i++) {
      const dx = rX[i + 1] - rX[i], dz = rZ[i + 1] - rZ[i], L = Math.hypot(dx, dz) || 1e-6, ux = dx / L, uz = dz / L, px = x - rX[i], pz = z - rZ[i]; let s = px * ux + pz * uz; const t = pz * ux - px * uz, c = s < 0 ? 0 : s > L ? L : s, q = Math.hypot(px - ux * c, pz - uz * c);
      if (q < best - 1e-6) { best = q; if (s < 0 && i > a) s = 0; if (s > L && i < e - 1) s = L; out2[0] = rL[i] + s; out2[1] = (s === c && s >= 0 && s <= L) || (i === a && s < 0) || (i === e - 1 && s > L) ? t : Math.sign(t) * q; }
    }
  };
  // raised track beds slope down to a crossing: their reference line starts at the low end (pipeline/build_ground_tracks.py)
  const ramp = new Uint8Array(NL); if (!lod) for (let l = 0; l < NL; l++) if (p.lc[l] === TRACKROW && p.lv[l] === 3 && p.lr[l] >= 0) ramp[l] = 1; const rampY = (l, x, z) => { const r = p.lr[l]; proj(r, x, z); const f = out2[0] / (rL[r0[r + 1] - 1] || 1); return f <= 0 ? 0 : f >= 1 ? .15 : .15 * f * f * (3 - 2 * f); };
  // --- loops per label. flat arrays [x, z, offset, isArc, ...]
  const loopsOf = Array.from({ length: NL }, () => []); {
    const by = Array.from({ length: NL }, () => []); for (let a = 0; a < NA; a++) { if (p.al[a] !== 65535) by[p.al[a]].push(a * 2); if (p.ar[a] !== 65535) by[p.ar[a]].push(a * 2 + 1); }
    for (let l = 0; l < NL; l++) {
      const start = new Map(); for (const h of by[l]) { const a = h >> 1, k = key(h & 1 ? st[a + 1] - 1 : st[a]); const q = start.get(k); q ? q.push(h) : start.set(k, [h]); }
      const used = new Set(); for (const h0 of by[l]) {
        if (used.has(h0)) continue; const L = []; let h = h0, k0 = key(h & 1 ? st[(h >> 1) + 1] - 1 : st[h >> 1]), guard = 0, ok = false;
        while (guard++ < 100000) { used.add(h); const a = h >> 1, i0 = st[a], i1 = st[a + 1] - 1; if (h & 1) for (let i = i1; i > i0; i--) L.push(X[i], Z[i], off(l, S.get(key(i)), i), 1); else for (let i = i0; i < i1; i++) L.push(X[i], Z[i], off(l, S.get(key(i)), i), 1);
          const k = key(h & 1 ? i0 : i1); if (k === k0) { ok = true; break; } const q = start.get(k); const n = q && q.find(v => !used.has(v)); if (n === undefined) break; h = n; }
        if (ok && L.length >= 12) loopsOf[l].push(L);
      }
    }
  }
  const EX = (excl || []).map(q => q.map(([x, z]) => [(x - wx) * Q, (z - wz) * Q])), exBB = EX.map(q => [Math.min(...q.map(v => v[0])), Math.min(...q.map(v => v[1])), Math.max(...q.map(v => v[0])), Math.max(...q.map(v => v[1]))]);
  // exclusion polygons as triangles; carve() removes them exactly by successive line cuts
  const TR = EX.map(q => { const fl = q.flat(), t = earcut(fl), o = []; for (let i = 0; i < t.length; i += 3) { const P = [0, 1, 2].map(k => [fl[t[i + k] * 2], fl[t[i + k] * 2 + 1]]); if ((P[1][0] - P[0][0]) * (P[2][1] - P[0][1]) - (P[2][0] - P[0][0]) * (P[1][1] - P[0][1]) < 0) P.reverse(); o.push(P); } return o; });
  function carve(loops, x0, z0, sz, io) {
    let parts = [loops]; for (let e = 0; e < EX.length; e++) { const b = exBB[e]; if (b[0] >= x0 + sz || b[2] <= x0 || b[1] >= z0 + sz || b[3] <= z0) continue;
      for (const T3 of TR[e]) { if (Math.min(T3[0][0], T3[1][0], T3[2][0]) >= x0 + sz || Math.max(T3[0][0], T3[1][0], T3[2][0]) <= x0 || Math.min(T3[0][1], T3[1][1], T3[2][1]) >= z0 + sz || Math.max(T3[0][1], T3[1][1], T3[2][1]) <= z0) continue;
        const next = []; for (let P of parts) { for (let k = 0; k < 3 && P.length; k++) { const A = T3[k], B = T3[(k + 1) % 3], l = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1, la = -(B[1] - A[1]) / l, lb = (B[0] - A[0]) / l, [out, ins] = split(P, 2, la * A[0] + lb * A[1], io, la, lb); if (out.length) next.push(out); P = ins; } } parts = next; } }
    return parts;
  }
  const lerpLine = (A, i, B, j, a, b, c) => { let x1 = A[i], z1 = A[i + 1], o1 = A[i + 2], x2 = B[j], z2 = B[j + 1], o2 = B[j + 2]; if (x1 > x2 || (x1 === x2 && z1 > z2)) { let t = x1; x1 = x2; x2 = t; t = z1; z1 = z2; z2 = t; t = o1; o1 = o2; o2 = t; } const v = a * x1 + b * z1, f = (c - v) / (a * x2 + b * z2 - v); return [x1 + (x2 - x1) * f, z1 + (z2 - z1) * f, o1 + (o2 - o1) * f]; };
  const lerpPt = (A, i, B, j, ax, c) => { let x1 = A[i], z1 = A[i + 1], o1 = A[i + 2], x2 = B[j], z2 = B[j + 1], o2 = B[j + 2]; if (x1 > x2 || (x1 === x2 && z1 > z2)) { let t = x1; x1 = x2; x2 = t; t = z1; z1 = z2; z2 = t; t = o1; o1 = o2; o2 = t; } const f = ax ? (c - z1) / (z2 - z1) : (c - x1) / (x2 - x1); return [ax ? x1 + (x2 - x1) * f : c, ax ? c : z1 + (z2 - z1) * f, o1 + (o2 - o1) * f]; };
  // a lane, lot or lawn that starts behind a raised sidewalk starts 15 cm up. Corners of the mesh cells lie at terrain height, which made a step of 15 cm wherever such a corner lay close to the sidewalk: within 2 m the height fades out instead
  let RS = null; const beside = (x, z) => {
    if (lod || kind[lab] !== 2 || p.lc[lab] === 19 || p.lc[lab] === 20 /* gravel and ballast lie under the rails */) return 0; const B = 4 * Q;
    if (!RS) { RS = new Map(); for (let a = 0; a < NA; a++) { const l = p.al[a], r = p.ar[a]; if (l === 65535 || r === 65535 || !(kind[l] === 1 && kind[r] === 2 || kind[r] === 1 && kind[l] === 2)) continue;
      for (let i = st[a]; i < st[a + 1] - 1; i++) { if ((S.get(key(i)) | S.get(key(i + 1))) & 1) continue; const E = [X[i], Z[i], X[i + 1], Z[i + 1]], m = 2 * Q; for (let u = Math.floor((Math.min(E[0], E[2]) - m) / B); u <= (Math.max(E[0], E[2]) + m) / B; u++) for (let v = Math.floor((Math.min(E[1], E[3]) - m) / B); v <= (Math.max(E[1], E[3]) + m) / B; v++) { const k = u * 4096 + v, q = RS.get(k); q ? q.push(E) : RS.set(k, [E]); } } } }
    let d = 4 * Q * Q; for (const E of RS.get(Math.floor(x / B) * 4096 + Math.floor(z / B)) || []) { const dx = E[2] - E[0], dz = E[3] - E[1], t = Math.max(0, Math.min(1, ((x - E[0]) * dx + (z - E[1]) * dz) / (dx * dx + dz * dz || 1))), u = E[0] + dx * t - x, v = E[1] + dz * t - z; d = Math.min(d, u * u + v * v); }
    return .15 * (1 - Math.sqrt(d) / (2 * Q));
  };
  /** cut the region at x = c (ax 0), z = c (ax 1) or the line la*x + lb*z = c (ax 2) -> [below, above] */
  function split(loops, ax, c, io, la = 0, lb = 0) {
    const lo = [], hi = [], cr = [], f = ax === 2 ? (L, i) => la * L[i] + lb * L[i + 1] : (L, i) => L[i + ax];
    for (const L of loops) {
      const n = L.length; let mn = 1e9, mx = -1e9; for (let i = 0; i < n; i += 4) { const v = f(L, i); if (v < mn) mn = v; if (v > mx) mx = v; }
      if (mx <= c) { lo.push(L); continue; } if (mn >= c) { hi.push(L); continue; }
      let s0 = -1; for (let i = 0; i < n; i += 4) { const j = (i + 4) % n; if ((f(L, i) < c) !== (f(L, j) < c)) { s0 = i; break; } }
      let cur = null, first = null; for (let q = 0, i = s0; q <= n; q += 4, i = (i + 4) % n) {
        const j = (i + 4) % n, si = f(L, i) < c, sj = f(L, j) < c;
        if (q > 0) cur.p.push(L[i], L[i + 1], L[i + 2], L[i + 3]);
        if (q === n) break;
        if (si !== sj) { const P = ax === 2 ? lerpLine(L, i, L, j, la, lb, c) : lerpPt(L, i, L, j, ax, c); if (!L[i + 3]) P[2] = io || beside(P[0], P[1]); const nx = { p: [P[0], P[1], P[2], L[i + 3]], side: sj ? 0 : 1, next: null, seen: false }, X_ = { b: ax === 2 ? la * P[1] - lb * P[0] : P[1 - ax], up: si, end: cur, begin: nx };
          if (cur) cur.p.push(P[0], P[1], P[2], 0); else first = { X_, P }; cr.push(X_); cur = nx; if (q > 0 && i === s0) break; }
      }
      // close: the walk ended on the vertex before the first crossing
      cur.p.push(first.P[0], first.P[1], first.P[2], 0); first.X_.end = cur;
    }
    if (cr.length) {
      cr.sort((a, b) => a.b - b.b); const want = cr.length > 1 ? cr[0].up : true;
      for (let i = 0; i < cr.length; i++) { const w = i & 1 ? !want : want; if (cr[i].up !== w) for (let j = i + 1; j < cr.length; j++) if (cr[j].up === w) { const t = cr[i]; cr[i] = cr[j]; cr[j] = t; break; } }
      for (let i = 0; i + 1 < cr.length; i += 2) { const A = cr[i], B = cr[i + 1]; A.end.next = B.begin; B.end.next = A.begin; }
      for (const x of cr) { let c0 = x.begin; if (c0.seen) continue; const o = []; let q = c0, g = 0; while (q && !q.seen && g++ < 1e5) { q.seen = true; const a = q.p; for (let i = 0; i < a.length; i += 4) { const m = o.length; if (m && o[m - 4] === a[i] && o[m - 3] === a[i + 1]) { o[m - 1] = a[i + 3]; continue; } o.push(a[i], a[i + 1], a[i + 2], a[i + 3]); } q = q.next; }
        while (o.length > 4 && o[0] === o[o.length - 4] && o[1] === o[o.length - 3]) o.length -= 4; if (o.length >= 12) (c0.side ? hi : lo).push(o); }
    }
    return [lo, hi];
  }
  const area2 = (L) => { let a = 0; for (let i = 0, j = L.length - 4; i < L.length; j = i, i += 4) a += L[j] * L[i + 1] - L[i] * L[j + 1]; return a; };
  let lab = 0, vm = null, M = 0, ref = -1, face3 = null, vm3 = new Map();
  const V3 = (x, z, o) => { const k = Math.round(x * 8) * 4194304 + Math.round(z * 8), a = x / Q, b = z / Q, y = yAt(lab, a, b, o); let i = vm3.get(k); if (i !== undefined) return i; i = vert(a, y, b, face3[0] * .98, .2, face3[1] * .98, a * face3[1] - b * face3[0], 20 - y % 20, FACE | 4 << 8); vm3.set(k, i); return i; };
  const V = (x, z, o) => { if (face3) return V3(x, z, o); const k = Math.round(x * 8) * 4194304 + Math.round(z * 8); let i = vm.get(k); if (i !== undefined) return i; const a = x / Q, b = z / Q, e = lod ? 16 : 3, nx = H(a - e, b) - H(a + e, b), nz = H(a, b - e) - H(a, b + e), l = Math.hypot(nx, 2 * e, nz); proj(ref, a, b); i = vert(a, yAt(lab, a, b, o), b, nx / l, 2 * e / l, nz / l, out2[0], out2[1], M); vm.set(k, i); return i; };
  function emit(loops, x0, z0, sz) {
    const cell = cellOf((x0 + sz / 2) / Q, (z0 + sz / 2) / Q);
    const outer = [], holes = []; for (const L of loops) { const a = area2(L); if (a > 2) outer.push(L); else if (a < -2) holes.push(L); }
    for (const L of outer) {
      const n = L.length / 4, idx = []; let hs = null;
      if (holes.length) hs = outer.length === 1 ? holes : holes.filter(h => pip(L, h[0], h[1]));
      if (n === 3 && !(hs && hs.length)) { face(V(L[0], L[1], L[2]), V(L[8], L[9], L[10]), V(L[4], L[5], L[6]), cell); continue; }
      const flat = [], hi = [], src = [L]; for (let i = 0; i < L.length; i += 4) flat.push(L[i], L[i + 1]); if (hs) for (const h of hs) { hi.push(flat.length / 2); src.push(h); for (let i = 0; i < h.length; i += 4) flat.push(h[i], h[i + 1]); }
      for (const q of src) for (let i = 0; i < q.length; i += 4) idx.push(V(q[i], q[i + 1], q[i + 2]));
      const t = earcut(flat, hi.length ? hi : undefined); for (let i = 0; i < t.length; i += 3) { const a = t[i], b = t[i + 1], c = t[i + 2], cr = (flat[2 * b] - flat[2 * a]) * (flat[2 * c + 1] - flat[2 * a + 1]) - (flat[2 * c] - flat[2 * a]) * (flat[2 * b + 1] - flat[2 * a + 1]); if (Math.abs(cr) < 1e-3) continue; cr > 0 ? face(idx[a], idx[c], idx[b], cell) : face(idx[a], idx[b], idx[c], cell); }
    }
  }
  const pip = (L, x, z) => { let c = false; for (let i = 0, j = L.length - 4; i < L.length; j = i, i += 4) if ((L[i + 1] > z) !== (L[j + 1] > z) && x < (L[j] - L[i]) * (z - L[i + 1]) / (L[j + 1] - L[i + 1]) + L[i]) c = !c; return c; };
  function rec(loops, x0, z0, sz) {
    if (!loops.length) return; const hit = exBB.some(b => b[0] < x0 + sz && b[2] > x0 && b[1] < z0 + sz && b[3] > z0);
    if (sz <= CELL) {
      const i = x0 / CELL, j = z0 / CELL, c = lod ? 0 : j * 128 + i, parts = hit ? carve(loops, x0, z0, sz, inner(lab)) : [loops]; if (lod || !RB[c]) { for (const q of parts) emit(q, x0, z0, sz); return; }
      if (RF[c]) { const io = inner(lab); for (const q of parts) for (const [k, s] of split(q, 0, x0 + HQ, io).entries()) if (s.length) for (const [m, t] of split(s, 1, z0 + HQ, io).entries()) if (t.length) {
        const x1 = x0 + k * HQ, z1 = z0 + m * HQ; if (!WA || !WA[(z1 / HQ) * 257 + x1 / HQ]) { emit(t, x1, z1, HQ); continue; }
        // a wall: each triangle of the cell is cut along its foot and its top, the strip between is drawn as a face
        const k0 = (z1 / HQ) * 257 + x1 / HQ, sv = [0, 1, 257, 258].map(o => WB.s[WB.i[k0 + o]]), [lo_, up_] = split(t, 2, x1 - z1, io, 1, -1);
        for (const [T3, b, c] of [[up_, (sv[1] - sv[0]) / HQ, (sv[3] - sv[1]) / HQ], [lo_, (sv[3] - sv[2]) / HQ, (sv[2] - sv[0]) / HQ]]) { if (!T3.length) continue; const l = Math.hypot(b, c); if (l < 1e-9) { emit(T3, x1, z1, HQ); continue; }
          const a0 = b / l * x1 + c / l * z1 - sv[0] / l, [A, B] = split(T3, 2, a0 - HALF / l, io, b / l, c / l), [C, D] = B.length ? split(B, 2, a0 + HALF / l, io, b / l, c / l) : [[], []]; if (A.length) emit(A, x1, z1, HQ); if (D.length) emit(D, x1, z1, HQ); if (C.length) { face3 = [-b / l, -c / l]; emit(C, x1, z1, HQ); face3 = null; } }
      } return; }
      // beside a cell in four: the common edge gets the same middle point
      const E = [[0, x0, i > 0 && RF[c - 1]], [0, x0 + sz, i < 127 && RF[c + 1]], [1, z0, j > 0 && RF[c - 128]], [1, z0 + sz, j < 127 && RF[c + 128]]].filter(e => e[2]); for (const q of parts) emit(q.map(L => { const o = []; for (let i = 0; i < L.length; i += 4) { const j = (i + 4) % L.length; o.push(L[i], L[i + 1], L[i + 2], L[i + 3]); for (const [ax, v] of E) if (L[i + ax] === v && L[j + ax] === v) { const a = L[i + 1 - ax], b = L[j + 1 - ax], m = (ax ? x0 : z0) + HQ; if ((a < m && b > m) || (a > m && b < m)) { const y = L[i + 2] + (L[j + 2] - L[i + 2]) * (m - a) / (b - a); ax ? o.push(m, v, y, 0) : o.push(v, m, y, 0); } } } return o; }), x0, z0, sz); return;
    }
    if (loops.length === 1 && loops[0].length === 16 && !hit && sz > CELL) { const L = loops[0], io = inner(lab); let ok = true; for (let i = 0; i < 16; i += 4) if (L[i + 3] || L[i + 2] !== io) ok = false; if (ok && !lod) for (let z = z0 / CELL; ok && z < (z0 + sz) / CELL; z++) for (let x = x0 / CELL; x < (x0 + sz) / CELL; x++) if (RB[z * 128 + x]) { ok = false; break; } if (ok && Math.abs(area2(L)) === 2 * sz * sz) { for (let z = z0; z < z0 + sz; z += CELL) for (let x = x0; x < x0 + sz; x += CELL) { const a = V(x, z, io), b = V(x + CELL, z, io), c = V(x + CELL, z + CELL, io), d = V(x, z + CELL, io), k = cellOf((x + CELL / 2) / Q, (z + CELL / 2) / Q); face(a, c, b, k); face(a, d, c, k); } return; } }
    const h = sz / 2, io = inner(lab), [a, b] = split(loops, 0, x0 + h, io); if (a.length) { const [c, d] = split(a, 1, z0 + h, io); rec(c, x0, z0, h); rec(d, x0, z0 + h, h); } if (b.length) { const [c, d] = split(b, 1, z0 + h, io); rec(c, x0 + h, z0, h); rec(d, x0 + h, z0 + h, h); }
  }
  for (lab = 0; lab < NL; lab++) { vm = new Map(); vm3 = new Map(); ref = p.lr[lab]; M = p.lc[lab] | (p.lv[lab] & 63) << 8 | (ref >= 0 ? refBase + ref + 1 : 0) << 14; rec(loopsOf[lab], 0, 0, W); loopsOf[lab] = null; }
  const strips = [];        // [arc, side, width, material, lift, long edges only]: cast curbs and gutter pans, laid on the finished surface further down
  /** a strip along an arc that hugs the drawn triangles: a row of vertices at every bend and every 8 m cell line, the only places where the pavement edge itself bends */
  const hole = (x, z) => exBB.some((b, e) => x * Q >= b[0] && x * Q <= b[2] && z * Q >= b[1] && z * Q <= b[3] && TR[e].some(t => { for (let k = 0; k < 3; k++) { const A = t[k], B = t[(k + 1) % 3]; if ((B[0] - A[0]) * (z * Q - A[1]) - (B[1] - A[1]) * (x * Q - A[0]) < 0) return false; } return true; }));
  function strip(a, sd, wd, m, lift, rl) {
    const i0 = st[a], i1 = st[a + 1] - 1, closed = key(i0) === key(i1), cut = []; let run = 0, pa = -1, pb = -1; const nrmAt = (i) => { const j = Math.min(i, i1 - 1), dx = X[j + 1] - X[j], dz = Z[j + 1] - Z[j], l = Math.hypot(dx, dz) || 1; return [dz / l * sd, -dx / l * sd]; }, cl = (v) => v < .02 ? .02 : v > 1023.98 ? 1023.98 : v;
    const put = (x, z, nx, nz) => { if (EX.length && hole(x, z)) { pa = -1; return; } if (rl >= 0 && ramp[rl] && rampY(rl, x, z) < .03) { pa = -1; return; } const xo = cl(x + nx * wd), zo = cl(z + nz * wd); let ya = yq(cl(x + nx * .03), cl(z + nz * .03)), yb = yq(cl(x + nx * (wd - .02)), cl(z + nz * (wd - .02))); if (Math.abs(ya - yb) > .1) yb = ya = Math.min(ya, yb); const va = vert(x, ya + lift, z, 0, 1, 0, run, 0, m), vb = vert(xo, yb + lift, zo, 0, 1, 0, run, wd, m); if (pa >= 0) { const c = cellOf(x, z); sd < 0 ? (face(pa, vb, va, c), face(pa, pb, vb, c)) : (face(pa, va, vb, c), face(pa, vb, pb, c)); } pa = va; pb = vb; };
    for (let i = i0; i <= i1; i++) {
      const n1 = i === i0 ? (closed ? nrmAt(i1 - 1) : nrmAt(i0)) : nrmAt(i - 1), n2 = i === i1 ? (closed ? nrmAt(i0) : nrmAt(i1 - 1)) : nrmAt(i); let nx = n1[0] + n2[0], nz = n1[1] + n2[1]; const q = Math.max(.6, (nx * nx + nz * nz) / 2); nx /= q; nz /= q;
      if (i > i0) { const x0 = X[i - 1] / Q, z0 = Z[i - 1] / Q, dx = X[i] / Q - x0, dz = Z[i] / Q - z0, L = Math.hypot(dx, dz), r0_ = run; cut.length = 0;
        for (const [u, d] of [[x0, dx], [z0, dz]]) if (Math.abs(d) > 1e-3) for (let g = Math.ceil(Math.min(u, u + d) / 4) * 4; g < Math.max(u, u + d); g += 4) if (g % 8 === 0 || fine(x0 + dx * (g - u) / d, z0 + dz * (g - u) / d)) cut.push((g - u) / d); wallCuts(x0, z0, dx, dz, cut); if (EX.length && exBB.some(b => Math.min(x0, x0 + dx) * Q < b[2] && Math.max(x0, x0 + dx) * Q > b[0] && Math.min(z0, z0 + dz) * Q < b[3] && Math.max(z0, z0 + dz) * Q > b[1])) { const n = Math.ceil(L / .6); let was = hole(x0, z0); for (let k = 1; k <= n; k++) { const now = hole(x0 + dx * k / n, z0 + dz * k / n); if (now !== was) cut.push((k - 1) / n, k / n); was = now; } } cut.sort((p, q) => p - q); let last = 0; for (const t of cut) { if ((t - last) * L < .5 || (1 - t) * L < .5) continue; last = t; run = r0_ + L * t; put(x0 + dx * t, z0 + dz * t, n1[0], n1[1]); } run = r0_ + L; }
      put(X[i] / Q, Z[i] / Q, nx, nz);
    }
  }
  // --- vertical faces: curbs, sea walls, skirts
  for (let a = 0; a < NA; a++) {
    const L = p.al[a], R = p.ar[a], bL = L === 65535, bR = R === 65535; if (!bL && !bR && kind[L] === kind[R] && kind[L] !== 1) continue;
    // curb: a 17 cm cast strip laid on the raised side of every kerbed road edge
    if (!lod && !bL && !bR && (kind[L] === 0) !== (kind[R] === 0)) { const lo = kind[L] === 0 ? L : R, up = lo === L ? R : L; if (kind[up] !== 3 && !((p.lc[lo] === ROAD || p.lc[lo] === JUNCTION) && p.lv[lo])) { if (!DRV[p.lc[up]]) strips.push([a, up === R ? 1 : -1, .17, CURB, .002, 0, up]); if (p.lc[lo] !== TRACK && p.lc[up] !== TRACKROW && p.lc[up] !== PLATFORM) strips.push([a, up === R ? -1 : 1, .36, CURB | 1 << 8, .004, DRV[p.lc[up]]]); } }
    if (lod && !bL && !bR && kind[L] !== 3 && kind[R] !== 3) continue; let run = 0;
    for (let i = st[a]; i < st[a + 1] - 1; i++) {
      const A = [X[i], Z[i], off(bL ? R : L, S.get(key(i)), i), 0], B = [X[i + 1], Z[i + 1], off(bL ? R : L, S.get(key(i + 1)), i + 1), 0], A2 = [X[i], Z[i], bR || bL ? 0 : off(R, S.get(key(i)), i), 0], B2 = [X[i + 1], Z[i + 1], bR || bL ? 0 : off(R, S.get(key(i + 1)), i + 1), 0];
      if (!bL && !bR && Math.abs(A[2] - A2[2]) < .004 && Math.abs(B[2] - B2[2]) < .004) { run += Math.hypot(B[0] - A[0], B[1] - A[1]) / Q; continue; }
      const cut = [0, 1], f = (v0, v1) => { if (v0 === v1) return; const m = Math.min(v0, v1), M_ = Math.max(v0, v1); for (let c = (Math.floor(m / CELL) + 1) * CELL; c < M_; c += CELL) cut.push((c - v0) / (v1 - v0)); if (!lod) for (let c = (Math.floor((m - HQ) / CELL) + 1) * CELL + HQ; c < M_; c += CELL) { const t = (c - v0) / (v1 - v0); if (fine((A[0] + (B[0] - A[0]) * t) / Q, (A[1] + (B[1] - A[1]) * t) / Q)) cut.push(t); } }; f(A[0], B[0]); f(A[1], B[1]); wallCuts(A[0] / Q, A[1] / Q, (B[0] - A[0]) / Q, (B[1] - A[1]) / Q, cut); if (WA) cut.sort((x, y) => x - y);
      const pit = !bL && !bR && EX.length && exBB.some(b => Math.min(A[0], B[0]) < b[2] && Math.max(A[0], B[0]) > b[0] && Math.min(A[1], B[1]) < b[3] && Math.max(A[1], B[1]) > b[1]);      // no curb over an opening in the ground
      if (pit) { const at = (t) => hole((A[0] + (B[0] - A[0]) * t) / Q, (A[1] + (B[1] - A[1]) * t) / Q), n = Math.ceil(Math.hypot(B[0] - A[0], B[1] - A[1]) / Q / .3); let was = at(0); for (let k = 1; k <= n; k++) { const now = at(k / n); if (now !== was) cut.push((k - .5) / n); was = now; } } cut.sort((x, y) => x - y);
      const dx = B[0] - A[0], dz = B[1] - A[1], len = Math.hypot(dx, dz) || 1, nx = dz / len, nz = -dx / len;     // right of a->b in (x,z): the RIGHT label's side is (−? ) resolved below
      for (let q = 0; q + 1 < cut.length; q++) { const u = cut[q], v = cut[q + 1]; if (v - u < 1e-7 || pit && hole((A[0] + dx * (u + v) / 2) / Q, (A[1] + dz * (u + v) / 2) / Q)) continue; const P = [u, v].map(t => { const x = (A[0] + dx * t) / Q, z = (A[1] + dz * t) / Q, o = A[2] + (B[2] - A[2]) * t, o2 = A2[2] + (B2[2] - A2[2]) * t; return [x, z, yAt(bL ? R : L, x, z, o), bL || bR ? 0 : yAt(R, x, z, o2), run + len * t / Q]; });
        // interior of the left label lies to the left in the (x,z) plane = direction (-dz, dx); the right label lies towards (dz, -dx)
        if (bL || bR) { const s = bR ? 1 : -1, l = bL ? R : L, rr = p.lr[l], m = p.lc[l] | (p.lv[l] & 63) << 8 | (rr >= 0 ? refBase + rr + 1 : 0) << 14, D = 12; const w = P.map(k => { proj(rr, k[0], k[1]); const s_ = out2[0], t_ = out2[1]; return [vert(k[0], k[2], k[1], nx * s * .2, .97, nz * s * .2, s_, t_, m), vert(k[0], k[2] - D, k[1], nx * s * .2, .97, nz * s * .2, s_, t_, m)]; }); const c = cellOf(P[0][0], P[0][1]); s > 0 ? (face(w[0][0], w[1][0], w[1][1], c), face(w[0][0], w[1][1], w[0][1], c)) : (face(w[0][0], w[1][1], w[1][0], c), face(w[0][0], w[0][1], w[1][1], c)); continue; }
        const up = (P[0][2] + P[1][2]) > (P[0][3] + P[1][3]), s = up ? 1 : -1, hiL = up ? L : R, loL = up ? R : L, water = kind[loL] === 3, m = FACE | (water ? (p.lv[loL] ? 3 : HARD[p.lc[hiL]] ? 1 : 2) : 0) << 8, c = cellOf(P[0][0], P[0][1]);
        const w = P.map(k => { const t = Math.max(k[2], k[3]), b = Math.min(k[2], k[3]); return [vert(k[0], t, k[1], nx * s, 0, nz * s, k[4], 0, m), vert(k[0], b, k[1], nx * s, 0, nz * s, k[4], t - b, m)]; });
        s > 0 ? (face(w[0][0], w[1][0], w[1][1], c), face(w[0][0], w[1][1], w[0][1], c)) : (face(w[0][0], w[1][1], w[1][0], c), face(w[0][0], w[0][1], w[1][1], c));
      }
      run += len / Q;
    }
  }
  // --- sort triangles by cell (faces only: walls are skipped by the query because they are vertical)
  const cs = new Uint32Array(128 * 128 + 1); for (let i = 0; i < nt; i++) cs[tc[i] + 1]++; for (let i = 0; i < 16384; i++) cs[i + 1] += cs[i]; let idx = new Uint32Array(nt * 3); { const w = cs.slice(); for (let i = 0; i < nt; i++) { const k = w[tc[i]]++ * 3; idx[k] = tri[i * 3]; idx[k + 1] = tri[i * 3 + 1]; idx[k + 2] = tri[i * 3 + 2]; } }
  let yc = -1; const yq = (x, z) => { const c = cellOf(x, z); let b = null; yc = -1; for (let i = cs[c]; i < cs[c + 1]; i++) { const A = idx[i * 3] * 3, B = idx[i * 3 + 1] * 3, C = idx[i * 3 + 2] * 3, ax = pos[A], az = pos[A + 2], v0x = pos[B] - ax, v0z = pos[B + 2] - az, v1x = pos[C] - ax, v1z = pos[C + 2] - az, d = v0x * v1z - v1x * v0z; if (Math.abs(d) < 1e-6) continue; const px = x - ax, pz = z - az, u = (px * v1z - v1x * pz) / d, v = (v0x * pz - px * v0z) / d; if (u >= -1e-3 && v >= -1e-3 && u + v <= 1.002) { const y = pos[A + 1] + u * (pos[B + 1] - pos[A + 1]) + v * (pos[C + 1] - pos[A + 1]); if (b === null || y > b) { b = y; yc = mat[idx[i * 3]] & 255; } } } return b === null ? H(x, z) : b; };
  // --- rails (drawn from the shared network so vehicles sit on them)
  const extra0 = nt, cast = []; if (!lod && p.tn && p.tn.length) {      // cast: steel laid with the rails, [x, z, ux, uz, a0, a1, b0, b1, material]
    const seg = new Map(), LN = [];
    let x = 0, z = 0, i = 0; const sx = (v) => ((v + 32768) & 65535) - 32768; for (let k = 0; k < p.tn.length; k++) {
      const P = []; for (let j = 0; j < p.tn[k]; j++, i++) { x = sx(x + p.tx[i]); z = sx(z + p.tz[i]); P.push([(x & 65535) / 32, (z & 65535) / 32]); }
      if (p.tk[k]) continue;                             // railway and LRT rails belong to the structures module
      // Each rail lies on the drawn surface: a point wherever it crosses a terrain grid line or cell diagonal (the surface bends there), at most 2 m apart.
      LN.push(P); const st = T.step, cut = [];
      for (const g of [-.7475, .7475]) {
        const R = []; for (let j = 0; j < P.length; j++) { const a = P[Math.max(0, j - 1)], b = P[Math.min(P.length - 1, j + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; R.push([P[j][0] - (b[1] - a[1]) / l * g, P[j][1] + (b[0] - a[0]) / l * g]); }
        const m = RAIL | (g < 0 ? 0 : 3) << 8; let pa = -1, pb = -1, L = 0; const put = (x, z, rx, rz) => { const y = yq(Math.max(0, Math.min(1023.9, x)), Math.max(0, Math.min(1023.9, z))) + .012, va = vert(x + rx * .09, y, z + rz * .09, 0, 1, 0, L, g + .09, m), vb = vert(x - rx * .09, y, z - rz * .09, 0, 1, 0, L, g - .09, m); if (pa >= 0) { const cc = cellOf(x, z); face(pa, va, vb, cc); face(pa, vb, pb, cc); } pa = va; pb = vb; };
        for (let j = 1; j < R.length; j++) {
          const a = R[j - 1], b = R[j], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz); if (l < .01) continue; const rx = -dz / l, rz = dx / l; { const n = LN.length, e = [a[0], a[1], dx, dz, l, n]; for (let i = Math.floor(Math.min(a[0], b[0]) / 4); i <= Math.floor(Math.max(a[0], b[0]) / 4); i++) for (let q = Math.floor(Math.min(a[1], b[1]) / 4); q <= Math.floor(Math.max(a[1], b[1]) / 4); q++) { const c = i * 512 + q, S_ = seg.get(c); S_ ? S_.push(e) : seg.set(c, [e]); } } cut.length = 0; const n = Math.ceil(l / 2); for (let q = j === 1 ? 0 : 1; q <= n; q++) cut.push(q / n);
          for (const [u, v] of [[a[0], b[0]], [a[1], b[1]], [a[0] + a[1], b[0] + b[1]], [a[0] - a[1], b[0] - b[1]]]) { const d = v - u; if (Math.abs(d) < 1e-3) continue; for (let q = Math.ceil(Math.min(u, v) / st); q * st < Math.max(u, v); q++) cut.push((q * st - u) / d); }
          cut.sort((x, y) => x - y); let last = -1; const l0 = L; for (const t of cut) { if ((t - last) * l < .08 && t < 1) continue; last = t; L = l0 + l * t; put(a[0] + dx * t, a[1] + dz * t, rx, rz); }
        }
      }
    }
    // crossing frogs: a casting under every place where two rails cross; switches: point castings along both rails and the cover of the switch machine between them
    const seen = new Set(); for (const S_ of seg.values()) for (let i = 0; i < S_.length; i++) for (let j = i + 1; j < S_.length; j++) { const a = S_[i], b = S_[j]; if (a[5] === b[5]) continue; const d = a[2] * b[3] - a[3] * b[2]; if (Math.abs(d) < .03 * a[4] * b[4]) continue; const rx = b[0] - a[0], rz = b[1] - a[1], u = (rx * b[3] - rz * b[2]) / d, v = (rx * a[3] - rz * a[2]) / d; if (u < 0 || v < 0 || u > 1 || v > 1) continue; const x = a[0] + a[2] * u, z = a[1] + a[3] * u, c = Math.round(x * 4) * 8192 + Math.round(z * 4); if (seen.has(c) || x < 1 || z < 1 || x > 1023 || z > 1023) continue; seen.add(c); const h = Math.min(1.1, .14 / (Math.abs(d) / a[4] / b[4]) + .32); for (const q of [a, b]) cast.push([x, z, q[2] / q[4], q[3] / q[4], -h, h, -.105, .105, RAIL | 1 << 8]); }
    for (const P of LN) for (const e of [0, 1]) { const a = P[e ? P.length - 1 : 0]; if (a[0] < 6 || a[1] < 6 || a[0] > 1018 || a[1] > 1018) continue; let hit = null; for (const M_ of LN) { if (M_ === P) continue; for (let j = 1; j < M_.length && !hit; j++) { const b = M_[j - 1], dx = M_[j][0] - b[0], dz = M_[j][1] - b[1], l = Math.hypot(dx, dz) || 1, t = ((a[0] - b[0]) * dx + (a[1] - b[1]) * dz) / l; if (t < (j === 1 ? .5 : 0) || t > l - (j === M_.length - 1 ? .5 : 0)) continue; if (Math.abs((a[0] - b[0]) * dz - (a[1] - b[1]) * dx) / l < .12) hit = [dx / l, dz / l]; } if (hit) break; } if (!hit) continue;
      let q = e ? P.length - 2 : 1, vx = P[q][0] - a[0], vz = P[q][1] - a[1]; const s = vx * hit[0] + vz * hit[1] < 0 ? -1 : 1, ux = hit[0] * s, uz = hit[1] * s; for (const g of [-1, 1]) cast.push([a[0], a[1], ux, uz, .4, 4.6, g > 0 ? .54 : -.7, g > 0 ? .7 : -.54, RAIL | 1 << 8]); cast.push([a[0], a[1], ux, uz, .5, 1.35, -.26, .26, RAIL | 2 << 8]); }
    const n = new Uint32Array(nt * 3); n.set(idx); for (let q = extra0 * 3; q < nt * 3; q++) n[q] = tri[q]; idx = n;
  }
  const bars = [];      // the one exception: tops of the cycle-track curbs [x, z, ux, uz, y], wheels and feet meet them
  // --- street furniture of the road itself, drawn only (never part of the queries): gutter pans, catch-basin grates at the low points, tree pits, cycle-track curbs and posts
  if (!lod) {
    const e0 = nt, inEx = (x, z) => exBB.some((b, e) => x * Q >= b[0] && x * Q <= b[2] && z * Q >= b[1] && z * Q <= b[3] && TR[e].some(t => { let ok = true; for (let k = 0; k < 3; k++) { const A = t[k], B = t[(k + 1) % 3]; if ((B[0] - A[0]) * (z * Q - A[1]) - (B[1] - A[1]) * (x * Q - A[0]) < 0) ok = false; } return ok; }));
    const flat = (x, z, ux, uz, a0, a1, b0, b1, dy, m) => { const w = [[a0, b0], [a1, b0], [a1, b1], [a0, b1]].map(([a, b]) => { const X_ = Math.min(1023.95, Math.max(.05, x + ux * a - uz * b)), Z_ = Math.min(1023.95, Math.max(.05, z + uz * a + ux * b)); return vert(X_, yq(X_, Z_) + dy, Z_, 0, 1, 0, a, b, m); }), c = cellOf(x, z); face(w[0], w[2], w[1], c); face(w[0], w[3], w[2], c); };
    for (const [x, z, ux, uz, a0, a1, b0, b1, m] of cast) flat(x, z, ux, uz, a0, a1, b0, b1, .008, m);
    for (const [a, sd, wd, m, lift, drv, up] of strips) {
      const i0 = st[a], i1 = st[a + 1] - 1; if (EX.length && inEx(X[i0] / Q, Z[i0] / Q) && inEx(X[i1] / Q, Z[i1] / Q)) continue; strip(a, sd, wd, m, lift, up); if (m === CURB || drv) continue;
      let L = 0; for (let i = i0; i < i1; i++) L += Math.hypot(X[i + 1] - X[i], Z[i + 1] - Z[i]) / Q; if (L < 12) continue; const nG = Math.max(1, Math.round(L / 48));     // one grate per ~48 m, at the lowest spot of its stretch
      let g = 0, by = 1e9, bx = null, run = 0; const flush = () => { if (bx) { const [x, z, ux, uz] = bx; flat(x, z, ux * -sd, uz * -sd, -.31, .31, .03, .4, .009, CURB | 2 << 8); } bx = null; by = 1e9; };
      for (let i = i0; i < i1; i++) { const ax = X[i] / Q, az = Z[i] / Q, dx = X[i + 1] / Q - ax, dz = Z[i + 1] / Q - az, l = Math.hypot(dx, dz) || 1, n = Math.ceil(l / 3); for (let k = 0; k < n; k++) { const f = (k + .5) / n, r = run + l * f; if (r < 2.5 || r > L - 2.5 || l < .8) continue; const gi = Math.min(nG - 1, Math.floor(r / L * nG)); if (gi !== g) { flush(); g = gi; } const x = ax + dx * f, z = az + dz * f, y = H(x, z) + Math.abs(r / L * nG - gi - .5) * .15; if (y < by) { by = y; bx = [x, z, dx / l, dz / l]; } } run += l; } flush();
    }
    if (p.px) for (let i = 0; i < p.px.length; i++) { if (p.pskip && p.pskip[i]) continue; const x = p.px[i] / 32, z = p.pz[i] / 32, a = (p.pa[i] & 63) / 64 * Math.PI / 2; if (EX.length && inEx(x, z)) continue; flat(x, z, Math.cos(a), Math.sin(a), -.62, .62, -.62, .62, .006, 28 | (p.pa[i] & 128 ? 2 : 1) << 8); }
    // separated cycle tracks: a precast curb every 3 m and a flexible post every second gap along the painted buffer
    const box = (x, z, ux, uz, hl, hw, y0, h, m, top) => { const q = [[-hl, -hw], [hl, -hw], [hl, hw], [-hl, hw]].map(([a, b]) => [x + ux * a - uz * b, z + uz * a + ux * b, a, b]), c = cellOf(x, z), k = top; for (let e = 0; e < 4; e++) { const A = q[e], B = q[(e + 1) % 4], nx = e === 0 ? uz : e === 1 ? ux : e === 2 ? -uz : -ux, nz = e === 0 ? -ux : e === 1 ? uz : e === 2 ? ux : -uz, sx = (v) => e & 1 ? v[3] : v[2], a = vert(A[0], y0, A[1], nx, 0, nz, sx(A), 0, m), b = vert(B[0], y0, B[1], nx, 0, nz, sx(B), 0, m), d = vert(B[0] + (x - B[0]) * k, y0 + h, B[1] + (z - B[1]) * k, nx, .3, nz, sx(B), h, m), f = vert(A[0] + (x - A[0]) * k, y0 + h, A[1] + (z - A[1]) * k, nx, .3, nz, sx(A), h, m); face(a, d, b, c); face(a, f, d, c); }
      const t = q.map(v => vert(v[0] + (x - v[0]) * k, y0 + h, v[1] + (z - v[1]) * k, 0, 1, 0, v[2], h, m)); face(t[0], t[2], t[1], c); face(t[0], t[3], t[2], c); };
    for (let r = 0; r < RN; r++) { const P = (k) => p.rp[k * RN + r] / 32, bR = P(8); if (bR < 2.1 || P(13) > 3.5 || P(13) < .5) continue; const off_ = P(0) - bR + .28, a = Math.max(P(2), 0) + 10, b = P(3) - 10; let n = Math.ceil(a / 3);
      for (let i = r0[r]; i < r0[r + 1] - 1; i++) { const dx = rX[i + 1] - rX[i], dz = rZ[i + 1] - rZ[i], l = Math.hypot(dx, dz); if (l < .05) continue; const ux = dx / l, uz = dz / l; for (; n * 3 < rL[i + 1]; n++) { const s = n * 3; if (s < rL[i] || s < a || s > b) continue; const x = rX[i] + ux * (s - rL[i]) - uz * off_, z = rZ[i] + uz * (s - rL[i]) + ux * off_; if (x < .5 || z < .5 || x > 1023.5 || z > 1023.5 || inEx(x, z)) continue;
        yq(x - uz * (bR + .5), z + ux * (bR + .5)); if (DRV[yc]) continue; const y = yq(x, z); if (yc !== ROAD) continue; if (n % 3 === 2) box(x, z, ux, uz, .045, .045, y, .86, FACE | 5 << 8, .25); else { box(x, z, ux, uz, .9, .11, y, .13, FACE | 4 << 8, .08); bars.push(x, z, ux, uz, y + .13); } } } }
    const n = new Uint32Array(nt * 3); n.set(idx); for (let q = e0 * 3; q < nt * 3; q++) n[q] = tri[q]; idx = n;
  }
  // --- suburban driveways: strips laid on the finished surface, with a small ramp over the curb
  if (!lod && p.dx) {
    const e0 = nt; let cx = 0, cz = 0; for (let d = 0; d < p.dx.length; d++) {
      { const a = p.dx[d] | p.dxh[d] << 8, b = p.dz[d] | p.dzh[d] << 8; cx += (a >> 1) ^ -(a & 1); cz += (b >> 1) ^ -(b & 1); } const x = cx / 8, z = cz / 8, ex = p.dex[d] / 4, ez = p.dez[d] / 4, L = Math.hypot(ex, ez); if (L < .4) continue; const k = p.dk[d], ux = ex / L, uz = ez / L, w = [1.25, 1.45, 2.6][k >> 2 & 3], m = DRIVEWAY | (k & 3 | 32) << 8, n = Math.max(1, Math.ceil(L / 1.6)), nc = w > 2 ? 2 : 1; if (exBB.some(b => b[0] < (x + ex) * Q && b[2] > x * Q && b[1] < z * Q && b[3] > z * Q)) continue;
      let prev = null; const row = (s, sy, dy) => { const r = []; for (let c = 0; c <= nc; c++) { const t = (c / nc * 2 - 1) * w, px = x + ux * s - uz * t, pz = z + uz * s + ux * t, qx = x + ux * sy - uz * t, qz = z + uz * sy + ux * t; r.push(vert(px, yq(Math.min(1023.9, Math.max(.1, qx)), Math.min(1023.9, Math.max(.1, qz))) + dy, pz, 0, 1, 0, s, t, m)); } if (prev) { const cc = cellOf(x, z); for (let c = 0; c < nc; c++) { face(prev[c], prev[c + 1], r[c + 1], cc); face(prev[c], r[c + 1], r[c], cc); } } prev = r; };
      if (k & 16) { row(-.6, -.6, .006); row(-.02, .3, .02); } for (let j = 0; j <= n; j++) row(L * j / n + (j ? 0 : k & 16 ? .25 : 0), L * j / n + (j ? 0 : .25), .018);
    }
    const n = new Uint32Array(nt * 3); n.set(idx); for (let q = e0 * 3; q < nt * 3; q++) n[q] = tri[q]; idx = n;
  }
  let y0 = 1e9, y1 = -1e9; for (let i = 1; i < nv * 3; i += 3) { if (pos[i] < y0) y0 = pos[i]; if (pos[i] > y1) y1 = pos[i]; }
  let prm = null; if (RN) { prm = new Float32Array(RN * 16); for (let r = 0; r < RN; r++) for (let k = 0; k < 16; k++) prm[r * 16 + k] = p.rp[k * RN + r] / 32; }
  const r = { id, pos: pos.slice(0, nv * 3), nrm: nrm.slice(0, nv * 4), sta: sta.slice(0, nv * 2), mat: mat.slice(0, nv), idx, cs, prm, y0, y1, nt, bars: new Float32Array(bars) }; { const c = chunk(r.pos, idx, 128, 8); r.draw = c.idx; r.cells = c.cells; if (flat && !lod) r.thin = hairs(c, r.mat); } r.transfer = [r.draw.buffer, r.pos.buffer, r.nrm.buffer, r.sta.buffer, r.mat.buffer, r.idx.buffer, r.cs.buffer]; if (prm) r.transfer.push(prm.buffer); return r;
}
