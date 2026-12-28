// Streamed directed-lane graph. Edges come from public/data/traffic/<tx>_<tz>.bin (pipeline/build_traffic.py); lanes, turn curves and conflicts are derived lazily.
import { TILE, clamp } from '../../core/util.js';
export const CLS = ['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'residential', 'unclassified', 'living_street', 'service'];
export const RANK = [6, 5, 4, 3, 2, 1, 1, 0, -1], LW = [3.7, 3.6, 3.4, 3.3, 3.3, 3.3, 3.3, 3.3, 3];
const CELL = 64, ck = (i, j) => (i + 2048) * 4096 + j + 2048;
const undelta = (d, k, n) => { const o = new Float64Array(n); let v = 0; for (let i = 0; i < n; i++) { v = (v + d[i]) << 16 >> 16; o[i] = v * k; } return o; };

/** polyline with arc length: p = [x,z,y]*n */
export class Path {
  constructor(p) { this.p = p; const n = this.n = p.length / 3; this.S = new Float32Array(n); for (let i = 1; i < n; i++) this.S[i] = this.S[i - 1] + Math.hypot(p[i * 3] - p[i * 3 - 3], p[i * 3 + 1] - p[i * 3 - 2]); this.L = this.S[n - 1]; this.h = 0; }
  /** out = [x, z, y, dx, dz] ; extrapolates past the ends. (S.length, not this.n: a Lane's n is its lane count) */
  at(s, o) { const S = this.S, n = S.length, p = this.p; let i = this.h; if (i > n - 2 || S[i] > s) i = 0; while (i < n - 2 && S[i + 1] < s) i++; this.h = i; const a = i * 3, L = S[i + 1] - S[i] || 1e-6, t = (s - S[i]) / L, dx = p[a + 3] - p[a], dz = p[a + 4] - p[a + 1], tc = t < 0 ? 0 : t > 1 ? 1 : t; o[0] = p[a] + dx * t; o[1] = p[a + 1] + dz * t; o[2] = p[a + 2] + (p[a + 5] - p[a + 2]) * tc; o[3] = dx / L; o[4] = dz / L; return o; }
}
const SAME = { 3403: 3409 };      // two node numbers for one place in the data (Spadina southbound at King): without this the lanes end in the junction, on the streetcar tracks
class Lane extends Path { constructor(p, o) { super(p); Object.assign(this, o); this.cars = []; this.nexts = null; this.into = []; this.sbm = 0; this.gh = []; this.tw = null; } }
const GRIP = 2.3;       // comfortable sideways acceleration in bends, m/s2
/** drop points that hardly matter, then round every corner with the largest arc that fits (radius by speed). p = [x,z,y]* */
function rounded(p, spd) {
  const n = p.length / 3; if (n < 3) return p; const keep = new Uint8Array(n); keep[0] = keep[n - 1] = 1; const st = [[0, n - 1]];
  while (st.length) { const [a, b] = st.pop(), ax = p[a * 3], az = p[a * 3 + 1], dx = p[b * 3] - ax, dz = p[b * 3 + 1] - az, L = dx * dx + dz * dz || 1e-9; let m = -1, w = 1; for (let i = a + 1; i < b; i++) { const t = clamp(((p[i * 3] - ax) * dx + (p[i * 3 + 1] - az) * dz) / L), d = Math.max(Math.hypot(p[i * 3] - ax - dx * t, p[i * 3 + 1] - az - dz * t) / 0.18, Math.abs(p[i * 3 + 2] - p[a * 3 + 2] - (p[b * 3 + 2] - p[a * 3 + 2]) * t) / 0.12); if (d > w) { w = d; m = i; } } if (m > 0) { keep[m] = 1; st.push([a, m], [m, b]); } }
  const q = []; for (let i = 0; i < n; i++) if (keep[i]) q.push([p[i * 3], p[i * 3 + 1], p[i * 3 + 2]]); const m = q.length, o = [...q[0]], R0 = clamp(spd * spd / 1.8, 9, 160), L = []; for (let i = 1; i < m; i++) L.push(Math.hypot(q[i][0] - q[i - 1][0], q[i][1] - q[i - 1][1]) || 1e-6);
  const H = new Float64Array(m); for (let i = 1; i < m - 1; i++) { const ax = (q[i][0] - q[i - 1][0]) / L[i - 1], az = (q[i][1] - q[i - 1][1]) / L[i - 1], bx = (q[i + 1][0] - q[i][0]) / L[i], bz = (q[i + 1][1] - q[i][1]) / L[i]; H[i] = Math.abs(Math.atan2(ax * bz - az * bx, ax * bx + az * bz)); }
  for (let i = 1; i < m - 1; i++) {
    const a = q[i - 1], c = q[i], b = q[i + 1], th = H[i], want = R0 * Math.tan(Math.min(th, 2.6) / 2), sh = (e, j) => e === 0 || e === m - 1 ? 0.92 : clamp(H[i] / (H[i] + H[e] + 1e-9), 0.2, 0.8), T = Math.min(want, L[i - 1] * sh(i - 1), L[i] * sh(i + 1)); if (th < 0.02 || T < 0.05) { o.push(...c); continue; }
    arc(o, [c[0] + (a[0] - c[0]) * T / L[i - 1], c[1] + (a[1] - c[1]) * T / L[i - 1], c[2] + (a[2] - c[2]) * T / L[i - 1]], c, [c[0] + (b[0] - c[0]) * T / L[i], c[1] + (b[1] - c[1]) * T / L[i], c[2] + (b[2] - c[2]) * T / L[i]], th, T);
  }
  o.push(...q[m - 1]); return new Float64Array(o);
}
/** circular arc from a to b with tangents meeting in c (both T away); appended to o including both ends */
function arc(o, a, c, b, th, T, step = 1.1) { const k = 4 / 3 * Math.tan(th / 4) / Math.tan(th / 2), n = clamp(Math.ceil(T * 2 / step), Math.ceil(th / 0.16), 40), l = o.length; for (let i = l && Math.hypot(o[l - 3] - a[0], o[l - 2] - a[1]) < 0.02 ? 1 : 0; i <= n; i++) { const t = i / n, u = 1 - t, w0 = u * u * u, w1 = 3 * u * u * t, w2 = 3 * u * t * t, w3 = t * t * t; for (let j = 0; j < 3; j++) o.push(w0 * a[j] + w1 * (a[j] + (c[j] - a[j]) * k) + w2 * (b[j] + (c[j] - b[j]) * k) + w3 * b[j]); } }
/** sharpest places of a path: [[s, radius]], one entry per bend below rMax. */
function bendsOf(P, rMax) { const out = [], a = [0, 0, 0, 0, 0], b = [0, 0, 0, 0, 0]; if (P.S.length < 3) return out; let cur = null; for (let s = 0.75; s < P.L - 0.75; s += 1) { P.at(s - 0.75, a); P.at(s + 0.75, b); const w = Math.abs(Math.atan2(a[3] * b[4] - a[4] * b[3], a[3] * b[3] + a[4] * b[4])), R = 1.5 / Math.max(w, 1e-4); if (R < rMax) { if (!cur) out.push(cur = [s, R, s]); else { cur[1] = Math.min(cur[1], R); cur[2] = s; } } else if (cur && s - cur[2] > 2) cur = null; } P.h = 0; return out; }

/** shapes a turn curve can take: [radius factor, 0 | 1 not before the end of the lane | 2 not after the start of the next, metres swung to the right in the middle]. tools/fit-lanes.mjs picks the one that keeps the wheels on the road */
export const TURNS = []; for (const m of [0, 1, 2]) for (const w of [0, -0.5, 0.5, -1, 1]) for (const f of [1, 0.8, 0.62, 1.35]) TURNS.push([f, m, w]);
export class Network {
  constructor(ctx) { this.ctx = ctx; this.tiles = new Map(); this.nodes = new Map(); this.grid = new Map(); this.sig = new Map(); this.sigGrid = new Map(); this.version = 0; this.t = 0; }
  async init() {
    const d = await this.ctx.loadJSON('data/furniture/signals.json'), F = await this.ctx.loadPack('data/traffic/fit.bin').catch(() => null); this.fit = F?.id.length ? new Map(Array.from(F.id, (g, i) => [g, i])) : null; this.fitD = F; this.trap = F?.trap ? new Set(F.trap) : null; this.early = F?.la ? new Map(Array.from(F.la, (a, i) => [a, F.lv[i]])) : null; this.shape = F?.ta ? new Map(Array.from(F.ta, (a, i) => [a * 4194304 + F.tb[i], F.tv[i]])) : null; this.gone = new Map(); for (let i = 0, k = 0; i < (F?.tile?.length || 0); i += 3) { this.gone.set(F.tile[i] + '_' + F.tile[i + 1], new Set(F.drop.subarray(k, k + F.tile[i + 2]))); k += F.tile[i + 2]; }      // tools/fit-lanes.mjs: lanes moved onto the asphalt that is drawn
    for (const s of d?.signals || []) { this.sig.set(s.id, s); const k = ck(Math.floor(s.x / CELL), Math.floor(s.z / CELL)); if (!this.sigGrid.has(k)) this.sigGrid.set(k, []); this.sigGrid.get(k).push(s); }
    this.joinSignals();
  }
  /** Signals less than 45 m apart belong to one divided junction and run on one controller. The signal objects are shared with the lamps and people. */
  joinSignals() {
    const done = new Set(); for (const a of this.sig.values()) { if (done.has(a)) continue; done.add(a); const Q = [a]; for (const s of Q) for (const b of this.signalsNear(s.x, s.z, 45)) { if (done.has(b)) continue; let same = 0; for (const p of s.arms) for (const q of b.arms) { const d = Math.abs(((p.h - q.h) % 180 + 270) % 180 - 90); if (d < 25) same += p.p === q.p ? 1 : -1; } if (!same) continue;
      done.add(b); Q.push(b); b.cycle = s.cycle; b.split = same > 0 ? s.split : 1 - s.split; b.offset = same > 0 ? s.offset : s.offset - s.split * s.cycle; } }
  }
  async load(tx, tz, signal) {
    const [d, pk] = await Promise.all([this.ctx.loadPack(`data/traffic/${tx}_${tz}.bin`, signal), this.ctx.loadPack(`data/traffic/p${tx}_${tz}.bin`, signal), this.ctx.terrain.load(tx, tz)]); if (!d) return null;
    const T = { tx, tz, edges: [], e0: d.meta.e0, parked: pk, gone: this.gone?.get(tx + '_' + tz) }, x0 = tx * TILE, z0 = tz * TILE, X = undelta(d.px, 0.05, d.px.length), Z = undelta(d.pz, 0.05, d.pz.length), Y = undelta(d.py, 0.02, d.py.length); let o = 0;
    for (let i = 0; i < d.ep.length; i++) {
      if (!d.el[i]) { o += d.ep[i]; T.edges.push(null); continue; }      // a way without lanes is no street for cars (fit_road_graph.py: OFF)
      const n = d.ep[i], p = new Float64Array(n * 3); for (let k = 0; k < n; k++) { p[k * 3] = x0 + X[o + k]; p[k * 3 + 1] = z0 + Z[o + k]; p[k * 3 + 2] = Y[o + k]; } o += n;
      const e = new Path(p); Object.assign(e, { gid: d.meta.e0 + i, a: SAME[d.nid[d.ea[i]]] ?? d.nid[d.ea[i]], b: SAME[d.nid[d.eb[i]]] ?? d.nid[d.eb[i]], cls: d.ec[i], lf: d.el[i] >> 4, lb: d.el[i] & 15, fl: d.ef[i], spd: d.es[i] / 3.6, name: d.meta.names[d.en[i]], hw: d.ew[i] * 0.05, sh: d.eh[i] * 0.05, trim: [d.et[i * 2] * 0.2, d.et[i * 2 + 1] * 0.2], ctl: [d.ek[i] & 15, d.ek[i] >> 4], pk: pk?.pk[i] || 0, n0: d.el[i] >> 4, stops: null, lanes: null, T, dead: false, seen: 0 });
      if (e.pk && e.cls >= 2 && e.cls <= 3) { if (e.pk & 1 && e.lf > 1) e.lf--; if (e.lb ? e.pk & 2 && e.lb > 1 : e.pk & 2 && e.lf > 1) e.lb ? e.lb-- : e.lf--; }      // curb lane taken by parking
      { const k = this.fit?.get(e.gid); if (k !== undefined) { const F = this.fitD, n = F.n[k]; e.lf = n >> 4; e.lb = n & 15; const w = F.w[k] / 50; e.fit = [F.c[k] / 10 + (e.lb - e.lf) * w / 2, w]; } }
      T.edges.push(e); for (const [id, end] of [[e.a, 0], [e.b, 1]]) { let N = this.nodes.get(id); if (!N) this.nodes.set(id, N = { id, l: [], x: 0, z: 0, conns: new Map(), clr: false }); N.l.push([e, end]); N.x = p[end ? n * 3 - 3 : 0]; N.z = p[end ? n * 3 - 2 : 1]; this.reset(N); }
      const seen = new Set(); for (let k = 0; k < n - 1; k++) { const ax = p[k * 3], az = p[k * 3 + 1], bx = p[k * 3 + 3], bz = p[k * 3 + 4], m = Math.ceil(Math.hypot(bx - ax, bz - az) / 40); for (let q = 0; q <= m; q++) seen.add(ck(Math.floor((ax + (bx - ax) * q / m) / CELL), Math.floor((az + (bz - az) * q / m) / CELL))); } e.cells = seen; for (const c of seen) { if (!this.grid.has(c)) this.grid.set(c, []); this.grid.get(c).push(e); }
    }
    for (let i = 0; i < d.se.length; i++) { const e = T.edges[d.se[i]], sg = this.sig.get(d.si[i]); if (!e || !sg || (e.cls === 0 && !(e.fl & 4))) continue; { const a = e.at(d.sd[i] ? e.L - d.sp[i] * 0.1 : d.sp[i] * 0.1, [0, 0, 0, 0, 0]); if (Math.abs(a[2] - sg.y) > 4) continue; }      // decks pass over junctions
      (e.stops ||= []).push({ dir: d.sd[i], s: d.sp[i] * 0.1, sig: this.sig.get(d.si[i]), arm: d.sa[i] & 15, ph: d.sa[i] >> 4 }); }
    T.edges = T.edges.filter(Boolean); this.tiles.set(tx + '_' + tz, T); this.version++; return T;
  }
  unload(T) {
    this.tiles.delete(T.tx + '_' + T.tz); for (const e of T.edges) { e.dead = true; for (const c of e.cells) { const l = this.grid.get(c); l.splice(l.indexOf(e), 1); if (!l.length) this.grid.delete(c); } for (const id of [e.a, e.b]) { const N = this.nodes.get(id); if (!N) continue; N.l = N.l.filter(q => q[0] !== e); this.reset(N); if (!N.l.length) this.nodes.delete(id); } } this.version++;
  }
  /** topology around a node changed: drop its turn curves */
  reset(N) { for (const c of N.conns.values()) { c.dead = true; const I = c.B.into, i = I.indexOf(c); if (i >= 0) I.splice(i, 1); } N.conns.clear(); for (const [e] of N.l) if (e.lanes) for (const d of e.lanes) for (const l of d) l.nexts = null; }

  /** lane i (0 = leftmost) of edge e in direction dir (0 a->b, 1 b->a) */
  lane(e, dir, i) {
    if (!e.lanes) { e.lanes = [[], []]; for (let d = 0; d < 2; d++) { const n = d ? e.lb : e.lf; for (let k = 0; k < n; k++) e.lanes[d].push(this._mk(e, d, k, n)); } } return e.lanes[dir][i];
  }
  offset(e, dir, i) { if (e.fit) return (dir ? -e.fit[0] : e.fit[0]) + (i + 0.5) * e.fit[1]; const w = LW[e.cls], n = dir ? e.lb : e.lf; let o; if (!e.lb) { o = (i - (n - 1) / 2) * w; if (e.n0 > n && e.pk < 3) o += (e.pk & 1 ? -1 : 1) * w / 2; if (e.cls >= 4 && e.hw > 2.9 && e.pk && e.pk < 3) o += e.pk & 1 ? -0.9 : 0.9; } else { o = (i + 0.5) * w; if (e.cls >= 4 && e.pk) o = clamp(e.hw - 3.25, e.cls === 4 ? 1.45 : 0.75, o); else if (e.cls >= 5) o = Math.min(o, e.hw * 0.5); } return dir ? o - e.sh : o + e.sh; }     // metres right of travel, from the mapped centreline
  /** A ramp's mapped line runs into the middle of the main carriageway. -> [start, end] of {p: main edge, need, side}: there the ramp keeps to the outer lane instead. */
  ramp(e) {
    const o = [0, 0, 0, 0, 0], q = [0, 0, 0, 0, 0]; return [e.a, e.b].map((id, end) => { const N = this.nodes.get(id); if (!N || e.L < 60) return null; const S = (x, d) => end ? x.L - d : d; let m = null; e.at(S(e, 2), o);
      for (const [x, xe] of N.l) { if (x === e || xe !== end || x.lb || x.lf <= e.lf || x.L < 60 || !(x.cls <= 1 || x.fl & 4)) continue; x.at(S(x, 2), q); if (o[3] * q[3] + o[4] * q[4] > 0.9 && (!m || x.lf > m.lf)) m = x; } if (!m) return null;
      const f = (d) => { m.at(S(m, d), q); e.at(S(e, d), o); return (o[0] - q[0]) * -q[4] + (o[1] - q[1]) * q[3]; }, side = Math.sign(f(45)) || 1, need = (m.lf - e.lf) / 2 * LW[m.cls] + m.sh * side; return { m, side, need, sh: (d) => d > 150 || d > m.L ? 0 : side * Math.max(0, need - side * f(d)) }; });
  }
  _mk(e, d, k, n) {
    const P = e.p, N = e.n, off = this.offset(e, d, k), t0 = e.trim[d], t1 = e.trim[1 - d], L = e.L, q = [], a = [0, 0, 0, 0, 0], sg = d ? -1 : 1, S0 = d ? L - t0 : t0, S1 = d ? t1 : L - t1;
    const push = (x, z, y, nx, nz) => q.push(x + nx * off, z + nz * off, y), end = (s) => { e.h = 0; e.at(s, a); push(a[0], a[1], a[2], -a[4] * sg, a[3] * sg); };
    end(S0); for (let j = 1; j < N - 1; j++) { const i = d ? N - 1 - j : j, s = e.S[i]; if ((s - S0) * sg < 0.4 || (S1 - s) * sg < 0.4) continue; let ax = P[i * 3] - P[i * 3 - 3], az = P[i * 3 + 1] - P[i * 3 - 2], bx = P[i * 3 + 3] - P[i * 3], bz = P[i * 3 + 4] - P[i * 3 + 1]; const la = Math.hypot(ax, az) || 1, lb = Math.hypot(bx, bz) || 1; ax /= la; az /= la; bx /= lb; bz /= lb; let mx = ax + bx, mz = az + bz; const lm = Math.hypot(mx, mz) || 1; mx /= lm; mz /= lm; const c = Math.max(0.5, mx * ax + mz * az); push(P[i * 3], P[i * 3 + 1], P[i * 3 + 2], -mz * sg / c, mx * sg / c); } end(S1);
    let R = null; if (!d && !e.lb && (e.fl & 4 || e.cls <= 1) && (R = this.ramp(e)) && (R[0] || R[1])) {      // resample the ends and slide them onto the outer lane
      const P = new Path(new Float64Array(q)), o = [0, 0, 0, 0, 0]; q.length = 0; const m = Math.ceil(P.L / 6); for (let i = 0; i <= m; i++) { const s = P.L * i / m, x = (R[0] ? R[0].sh(s + t0) : 0) + (R[1] ? R[1].sh(P.L - s + t1) : 0); P.at(s, o); q.push(o[0] - o[4] * x, o[1] + o[3] * x, o[2]); } } else R = null;
    const l = new Lane(rounded(q, e.spd), { edge: e, dir: d, i: k, n, spd: e.spd, turn: 0, node: d ? e.a : e.b, from: d ? e.b : e.a, ctl: e.ctl[d ? 0 : 1], stop: null, gate: null });
    if (l.L < 0.01) l.L = 0.01; for (const s of e.stops || []) if (s.dir === d && s.sig) { const at = clamp(s.s - t0, 0, l.L); if (!l.stop || at < l.stop.s) l.stop = { s: Math.max(0.5, at - 0.4), sig: s.sig, ph: s.ph, arm: s.arm }; }
    { const b = l.stop && this.early?.get(e.gid * 32 + d * 16 + k); if (b) l.stop.s = Math.max(0.5, l.stop.s - b / 10); }      // the crosswalk is painted earlier than the signal's stop point
    l.bends = bendsOf(l, e.spd * e.spd / GRIP).map(b => [b[0], Math.max(2.2, Math.sqrt(GRIP * b[1])), b[2]]);
    if (R?.[0] && k === (R[0].side > 0 ? n - 1 : 0)) this.twin(l, () => { const m = R[0].m; return this.lane(m, 0, R[0].side > 0 ? m.lf - 1 : 0); }); return l;
  }
  /** l and its main lane start on top of each other (an exit): cars on one see cars on the other as long as they overlap */
  twin(l, f) { queueMicrotask(() => { const m = f(); if (!m) return; const a = [0, 0, 0, 0, 0], b = [0, 0, 0, 0, 0]; let e = 0; for (let s = 0; s < Math.min(l.L, m.L, 150); s += 3) { l.at(s, a); m.at(s, b); if (Math.hypot(a[0] - b[0], a[1] - b[1]) > 2.4) break; e = s; } l.tw = { l: m, e }; m.tw = { l, e }; l.sbm = Math.max(l.sbm, e); m.sbm = Math.max(m.sbm, e); }); }
  /** possible continuations of a lane: [{lane: turn curve, to: lane, w: weight}] */
  next(l) {
    if (l.nexts) return l.nexts; const N = this.nodes.get(l.node), out = l.nexts = []; if (!N) return out; const a = [0, 0, 0, 0, 0], b = [0, 0, 0, 0, 0]; l.h = 0; l.at(l.L, a); const cand = [];
    for (const [e, end] of N.l) { const dir = end ? 1 : 0, n = dir ? e.lb : e.lf; if (!n) continue; if (e === l.edge) continue; const q = this.lane(e, dir, 0); q.h = 0; q.at(0, b); const c = a[3] * b[3] + a[4] * b[4], s = a[3] * b[4] - a[4] * b[3]; const g = Math.atan2(s, c); if (Math.abs(g) < 2.4) cand.push([e, dir, n, g, RANK[e.cls]]); }      // no U-turns; dead ends simply end
    const th = l.edge.cls === 0 || l.edge.fl & 4 ? 0.12 : 0.6; let str = cand.filter(c => Math.abs(c[3]) < 0.75); if (str.length > 1) { const nm = str.find(c => c[0].name && c[0].name === l.edge.name); if (nm) str = [nm]; else str = [str.reduce((p, c) => Math.abs(c[3]) < Math.abs(p[3]) ? c : p)]; }
    const hasR = cand.some(c => c[3] > th && !str.includes(c)), hasL = cand.some(c => c[3] < -th && !str.includes(c));
    for (const c of cand) { const [e, dir, n, ang, rk] = c, S = str.includes(c), i = l.i, last = l.n - 1; let to = -1, w = 1;
      if (S) { to = n === l.n ? i : l.n < n ? Math.min(n - 1, i + (hasL ? 0 : 0) + (i === last ? n - l.n : 0)) : i < n ? i : -1; if (to < 0 && l.n > n) { to = n - 1; } w = 6; if (l.n > 2 && ((hasL && i === 0) || (hasR && i === last))) w = 2; }
      else if (ang > 0) { if (i === last) { to = n - 1; w = 1.2; } } else if (i === 0) { to = 0; w = 1.1; }
      if (to < 0) continue; if (rk < 0) w *= 0.05; else if (rk < RANK[l.edge.cls]) w *= 0.35 + 0.1 * rk; if (e.cls === 0 || e.fl & 4) w = S ? 5 : 1.6; const o = this.nodes.get(dir ? e.a : e.b); if (o && o.l.length === 1) w *= e.L < 250 ? 0.002 : 0.1; const q = this.conn(N, l, this.lane(e, dir, to), S ? 0 : ang > 0 ? 1 : -1); const b = e.lanes[dir][to]; if (b.L < 10 && (b.ctl === 1 || b.ctl === 3)) w *= 0.1; if (q.R < 4.6) w *= q.R < 3 ? 0.02 : 0.15; if (this.trap?.has(e.gid * 2 + dir)) w *= 1e-4; out.push({ lane: q, to: e.lanes[dir][to], w }); }
    if (!out.length && cand.length) { const c = cand.reduce((p, q) => Math.abs(q[3]) < Math.abs(p[3]) ? q : p), to = Math.min(c[2] - 1, l.i); out.push({ lane: this.conn(N, l, this.lane(c[0], c[1], to), Math.abs(c[3]) < 0.75 ? 0 : Math.sign(c[3])), to: c[0].lanes[c[1]][to], w: 1 }); }
    return out;
  }
  conn(N, A, B, turn) {
    const key = A.edge.gid * 32 + A.dir * 16 + A.i + ':' + (B.edge.gid * 32 + B.dir * 16 + B.i); let c = N.conns.get(key); if (c) return c; c = this.curve(N, A, B, turn, TURNS[this.shape?.get((A.edge.gid * 32 + A.dir * 16 + A.i) * 4194304 + B.edge.gid * 32 + B.dir * 16 + B.i) || 0]);
    N.conns.set(key, c); B.into.push(c); B.sbm = Math.max(B.sbm, c.sb + 0.01); return c;
  }
  curve(N, A, B, turn, [RF, side, swing]) {
    // The curve may begin before the end of A (sa) and end inside B (sb), so that it is as wide as the junction allows.
    const a = [0, 0, 0, 0, 0], b = [0, 0, 0, 0, 0], q = []; let ma = Math.min(A.L * 0.45, A.stop ? Math.max(0, A.L - A.stop.s + 1.2) : A.ctl === 1 || A.ctl === 3 ? 4 : 30), mb = Math.min(B.L * 0.45, B.stop ? Math.max(0, B.stop.s - 7) : 30), sa = 0, sb = 0; A.at(A.L, a); B.at(0, b);
    const meet = () => { const dx = b[0] - a[0], dz = b[1] - a[1], c = a[3] * b[4] - a[4] * b[3]; return Math.abs(c) < 1e-3 ? null : [(dx * b[4] - dz * b[3]) / c, (a[3] * dz - a[4] * dx) / c]; }, ang = () => Math.atan2(a[3] * b[4] - a[4] * b[3], a[3] * b[3] + a[4] * b[4]), v = Math.min(A.spd, B.spd), link = A.edge.cls <= 1 || A.edge.fl & 4 || B.edge.fl & 4; let th = ang(), m = meet(); const fast = link && Math.abs(th) < 0.9;
    { const two = (l, m) => th < -0.3 && l.edge.lf && l.edge.lb ? 4 : m; var ca = two(A, 14), cb = two(B, 14); if (!fast && Math.abs(th) > 0.5) { ma = Math.min(ma, ca); mb = Math.min(mb, cb); } }      // a left turn must not cut across the opposite lanes
    if (side === 1) ma = 0; else if (side === 2) mb = 0; const corner = Math.abs(th) > 0.3 && m && m[0] + Math.min(ma, ca) > 1 && m[1] + Math.min(mb, cb) > 1;
    if (corner) { const R = (fast ? clamp(v * v / GRIP, 14, 70) : turn > 0 ? 8.5 : turn < 0 ? 12 : 16) * RF, c = fast ? 30 : 0, T = R * Math.tan(Math.min(Math.abs(th), 2.6) / 2); sa = clamp(T - m[0], 0, Math.min(ma, c || ca)); sb = clamp(T - m[1], 0, Math.min(mb, c || cb)); }
    else { const dx = b[0] - a[0], dz = b[1] - a[1], off = Math.abs(dz * a[3] - dx * a[4]), R = clamp(v * v / 1.7, 14, 90) * RF, need = clamp(Math.max(Math.sqrt(6 * off * R), R * Math.abs(th)), 0, 46) - (dx * a[3] + dz * a[4]); if (off > 0.08 || Math.abs(th) > 0.03) { const mc = A.n > 1 && A.n !== B.n ? 0 : ma; sa = clamp(need / 2, 0, mc); sb = clamp(need - sa, 0, mb); sa = clamp(need - sb, 0, mc); } for (const q of B.bends) if (q[2] < 8 && q[1] < v * 0.8) sb = Math.max(sb, Math.min(q[2] + 3, mb)); for (const q of A.bends) if (A.L - q[0] < 8 && q[1] < v * 0.8) sa = Math.max(sa, Math.min(A.L - q[0] + 3, ma)); }      // reach past small bends next to the joint
    A.at(A.L - sa, a); B.at(sb, b); th = ang(); m = meet(); const abs = Math.abs(th);
    if (corner && m && m[0] > 0.4 && m[1] > 0.4 && abs > 0.2 && abs < 2.7) { const T = Math.min(m[0], m[1], (fast ? 70 : 22) * RF * Math.tan(abs / 2)), y = (f) => a[2] + (b[2] - a[2]) * f, P = [a[0] + a[3] * m[0], a[1] + a[4] * m[0], y(0.5)], la = m[0] - T, lb = m[1] - T, L = la + lb + 1.6 * T; q.push(a[0], a[1], a[2]); arc(q, [a[0] + a[3] * la, a[1] + a[4] * la, y(la / L)], P, [b[0] - b[3] * lb, b[1] - b[4] * lb, y(1 - lb / L)], abs, T, 0.9); if (lb > 0.02) q.push(b[0], b[1], b[2]); }
    else { const d = Math.max(0.3, Math.hypot(b[0] - a[0], b[1] - a[1])), k = d * (abs < 0.6 ? 0.38 : abs < 2 ? 0.45 : 0.7), n = clamp(Math.ceil(d / 1.4), 2, 28); for (let i = 0; i <= n; i++) { const t = i / n, u = 1 - t, w0 = u * u * u, w1 = 3 * u * u * t, w2 = 3 * u * t * t, w3 = t * t * t; q.push(w0 * a[0] + w1 * (a[0] + a[3] * k) + w2 * (b[0] - b[3] * k) + w3 * b[0], w0 * a[1] + w1 * (a[1] + a[4] * k) + w2 * (b[1] - b[4] * k) + w3 * b[1], a[2] * u + b[2] * t); } }
    if (swing) { const P = new Path(new Float64Array(q)), o = [0, 0, 0, 0, 0], m = Math.max(4, Math.ceil(P.L)); q.length = 0; for (let i = 0; i <= m; i++) { P.at(P.L * i / m, o); const w = swing * Math.sin(Math.PI * i / m) ** 2; q.push(o[0] - o[4] * w, o[1] + o[3] * w, o[2]); } }
    const c = new Lane(new Float64Array(q), { edge: A.edge, conn: true, turn, A, B, N, sa, sb, users: new Set(), conf: null, node: B.node, spd: v, stop: null, bends: null, dead: false, R: 1e4 }); for (const e of bendsOf(c, 400)) c.R = Math.min(c.R, e[1]); if (swing) c.R = Math.min(c.R, c.L * c.L / (19.7 * Math.abs(swing))); c.spd = Math.min(v, Math.max(2.4, Math.sqrt(GRIP * c.R))); return c;
  }
  /** turn curves of the same node that cross or merge with c: [{c, s: my arc length at the conflict, so: theirs}] */
  conflicts(c) {
    const N = c.N; if (!N.allDone) { N.allDone = true; for (const [e, end] of N.l) { const dir = end ? 0 : 1, n = dir ? e.lb : e.lf; for (let i = 0; i < n; i++) this.next(this.lane(e, dir, i)); } for (const q of N.conns.values()) q.conf = null; }
    if (c.conf) return c.conf; const out = c.conf = []; for (const o of N.conns.values()) { if (o === c || o.A === c.A) continue; let s = -1, so = -1, s1 = -1; for (let i = 0; i < c.n; i++) for (let j = 0; j < o.n; j++) if ((c.p[i * 3] - o.p[j * 3]) ** 2 + (c.p[i * 3 + 1] - o.p[j * 3 + 1]) ** 2 < 5.76) { if (s < 0) s = c.S[i]; if (so < 0 || o.S[j] < so) so = o.S[j]; if (o.S[j] > s1) s1 = o.S[j]; }
      if (s < 0) for (let i = 0; i < c.n - 1 && s < 0; i++) for (let j = 0; j < o.n - 1; j++) if (cross(c.p, i * 3, o.p, j * 3)) { s = c.S[i]; so = o.S[j]; s1 = o.S[j + 1]; break; } if (s < 0 && o.B === c.B) { s = c.L; so = o.L; } let zip = false; if (o.B === c.B) { s1 = o.L; c.A.at(c.A.L, ca); o.A.at(o.A.L, cb); zip = ca[3] * cb[3] + ca[4] * cb[4] > 0.9; } if (s >= 0) out.push({ c: o, s, so, s1, zip }); }
    c.free = out.every(k => k.zip); c.zips = out.filter(k => k.zip).map(k => { let s = k.s; if (s < 3) for (let w = 0; w < 60; w += 2) { const a = c.A.L - c.sa - w, b = k.c.A.L - k.c.sa - w; if (a < 0 || b < 0) break; c.A.at(a, ca); k.c.A.at(b, cb); if (Math.hypot(ca[0] - cb[0], ca[1] - cb[1]) > 2.4) break; s = -w; } return { c: k.c, s }; });      // s: where the two get too close to be side by side (< 0: already on the approach)
         // lanes that join like a zip need no right of way
    c.bs = 1e9; for (let i = 0; i < c.n && c.sb > 1 && c.bs > 1e8; i++) for (let u = 0; u < c.sb; u += 1) { c.B.at(u, cb); if (Math.hypot(c.p[i * 3] - cb[0], c.p[i * 3 + 1] - cb[1]) < 2.4) { c.bs = c.S[i]; break; } }      // where it gets too close to the start of the lane it joins
    if (c.bs < 1e8) for (const z of c.zips) z.s = Math.min(z.s, c.bs);
    c.sib = []; for (const o of c.A.nexts || []) if (o.lane !== c) { let e = 0; const q = o.lane, sh = c.sa - q.sa; for (let u = 0; u < c.L; u += 1) { c.at(u, ca); const w = u - sh; if (w > q.L) break; if (w < 0) c.A.at(c.A.L - q.sa + w, cb); else q.at(w, cb); if (Math.hypot(ca[0] - cb[0], ca[1] - cb[1]) > 2.6) break; e = u; } c.sib.push({ c: q, e }); }      // curves leaving the same lane share its first e metres
    return out;
  }

  // ---- signals. Timing agreed with the furniture module: phase 0 green, amber 4 s, all red 2 s, then phase 1.
  phase(sig, t = this.t) { const c = sig.cycle, u = ((t + sig.offset) % c + c) % c, a = sig.split * c, p = u < a ? 0 : 1, r = p ? c - u : a - u; return PH[p * 3 + (r > 6 ? 0 : r > 2 ? 1 : 2)].left = r > 6 ? r - 6 : r > 2 ? r - 2 : r, PH[p * 3 + (r > 6 ? 0 : r > 2 ? 1 : 2)]; }
  /** 'g' | 'y' | 'r' for a phase group */
  light(sig, ph) { const q = this.phase(sig); return q.phase === ph ? q.state : 'r'; }
  signalState(id) { const s = this.sig.get(id); if (!s) return null; const q = this.phase(s), out = s.arms.map(a => a.p === q.phase ? q.state : 'r'); out.phase = q.phase; out.state = q.state; out.left = q.left; return out; }
  /** pedestrians crossing the leg of arm k: 'w' walk, 'f' flashing (finish crossing), 'd' don't walk */
  walkState(id, arm) { const s = this.sig.get(id); if (!s) return null; const q = this.phase(s), a = s.arms[arm], ped = Math.min(20, Math.max(8, Math.round((a?.w || 6) * 2 / 1.1))), ok = a && q.phase !== a.p; return { state: !ok || q.state !== 'g' ? 'd' : q.left > ped ? 'w' : 'f', left: ok ? q.left : 0 }; }
  signalsNear(x, z, r) { const out = [], a = Math.floor((x - r) / CELL), b = Math.floor((x + r) / CELL), c = Math.floor((z - r) / CELL), d = Math.floor((z + r) / CELL); for (let i = a; i <= b; i++) for (let j = c; j <= d; j++) for (const s of this.sigGrid.get(ck(i, j)) || []) if (Math.hypot(s.x - x, s.z - z) <= r) out.push(s); return out; }

  // ---- queries
  edgesNear(x, z, r, fn) { const m = ++this.mark || (this.mark = 1), a = Math.floor((x - r) / CELL), b = Math.floor((x + r) / CELL), c = Math.floor((z - r) / CELL), d = Math.floor((z + r) / CELL); for (let i = a; i <= b; i++) for (let j = c; j <= d; j++) { const l = this.grid.get(ck(i, j)); if (l) for (const e of l) if (e.seen !== m) { e.seen = m; fn(e); } } }
  /** nearest drivable road. heading in radians clockwise from north (-z), in the direction of traffic on the side of the road you are on */
  nearest(x, z, { maxDist = 200, named = false, y = null, minRank = -9 } = {}) {
    let best = null, bd = maxDist, bs = 0, bc = maxDist; for (const r of [70, 200]) { if (best || r > maxDist + 131) break; this.edgesNear(x, z, r, (e) => { if ((named && !e.name) || RANK[e.cls] < minRank) return; const p = e.p; for (let i = 0; i < e.n - 1; i++) { const ax = p[i * 3], az = p[i * 3 + 1], dx = p[i * 3 + 3] - ax, dz = p[i * 3 + 4] - az, t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)), d = Math.hypot(x - ax - dx * t, z - az - dz * t), k = d + (e.cls === 8 ? 5 : 0) + (y != null ? Math.abs(p[i * 3 + 2] - y) * 1.5 : 0); if (k < bc) { bc = k; bd = d; best = e; bs = e.S[i] + t * (e.S[i + 1] - e.S[i]); } } }); }
    if (!best) return null; const o = best.at(bs, [0, 0, 0, 0, 0]), side = (x - o[0]) * -o[4] + (z - o[1]) * o[3], back = best.lb && side < best.sh, h = Math.atan2(o[3], -o[4]);
    return { name: best.name, cls: CLS[best.cls], dist: bd, x: o[0], z: o[1], y: o[2], heading: back ? h + Math.PI : h, oneway: !best.lb, width: best.hw * 2, speed: Math.round(best.spd * 3.6), edge: best, s: bs, dir: back ? 1 : 0, bridge: !!(best.fl & 1), tunnel: !!(best.fl & 2) };
  }
  /** nearest lane centre: {x,y,z,heading,lane,s,dist} */
  laneAt(x, z, y = null) { const r = this.nearest(x, z, { y, maxDist: 60 }); if (!r) return null; let b = null, bd = 1e9; const o = [0, 0, 0, 0, 0]; for (let d = 0; d < 2; d++) for (let i = 0; i < (d ? r.edge.lb : r.edge.lf); i++) { const l = this.lane(r.edge, d, i), s = clamp((d ? r.edge.L - r.s : r.s) - r.edge.trim[d], 0, l.L); l.at(s, o); const q = Math.hypot(o[0] - x, o[1] - z); if (q < bd) { bd = q; b = { x: o[0], z: o[1], y: o[2], heading: Math.atan2(o[3], -o[4]), lane: l, s, dist: q, name: r.name, cls: r.cls }; } } return b; }

  // ---- routing over the whole city
  async graph() {
    return this._g ||= (async () => { const d = await this.ctx.loadPack('data/traffic/graph.bin'); if (!d) return null; const m = d.len.length, n = d.nx.length, a = new Int32Array(m), b = new Int32Array(m); let v = 0; for (let i = 0; i < m; i++) { v += d.a[i]; a[i] = SAME[v] ?? v; b[i] = SAME[v + d.ba[i]] ?? v + d.ba[i]; }
      const st = new Int32Array(n + 1), one = (i) => d.cls[i] & 128; for (let i = 0; i < m; i++) { st[a[i] + 1]++; if (!one(i)) st[b[i] + 1]++; } for (let i = 0; i < n; i++) st[i + 1] += st[i]; const adj = new Int32Array(st[n]), at = st.slice(); for (let i = 0; i < m; i++) { adj[at[a[i]]++] = i * 2; if (!one(i)) adj[at[b[i]]++] = i * 2 + 1; }
      return { ...d, a, b, st, adj, n, m }; })();
  }
  /** driving route between two {x,z} or [x,z]: {points:[[x,y,z]...], length m, duration s, steps:[{name, dist, turn, x, z}]} or null */
  async route(from, to) {
    const xz = (p) => Array.isArray(p) ? { x: p[0], z: p[p.length - 1] } : p; from = xz(from); to = xz(to);
    const g = await this.graph(); if (!g) return null; const near = (p) => { let b = -1, bd = 1e18; for (let i = 0; i < g.m; i++) { if ((g.cls[i] & 127) === 8) continue; const mx = (g.nx[g.a[i]] + g.nx[g.b[i]]) / 2 - p.x, mz = (g.nz[g.a[i]] + g.nz[g.b[i]]) / 2 - p.z, d = Math.min((g.nx[g.a[i]] - p.x) ** 2 + (g.nz[g.a[i]] - p.z) ** 2, (g.nx[g.b[i]] - p.x) ** 2 + (g.nz[g.b[i]] - p.z) ** 2, mx * mx + mz * mz); if (d < bd) { bd = d; b = i; } } return b; };
    const ea = near(from), eb = near(to); if (ea < 0 || eb < 0) return null; const src = [g.a[ea], g.b[ea]], dst = g.b[eb], dst2 = g.cls[eb] & 128 ? dst : g.a[eb], D = new Float32Array(g.n).fill(1e9), via = new Int32Array(g.n).fill(-1), H = new Heap(), tx = g.nx[dst], tz = g.nz[dst], hh = (i) => Math.hypot(g.nx[i] - tx, g.nz[i] - tz) / 27.8;
    for (const s of src) if (s === g.b[ea] || !(g.cls[ea] & 128)) { D[s] = Math.hypot(g.nx[s] - from.x, g.nz[s] - from.z) / 10; H.push(D[s] + hh(s), s); } let goal = -1;
    while (H.n) { const u = H.pop(); if (u === dst || u === dst2) { goal = u; break; } if (H.key > D[u] + hh(u) + 0.01) continue; for (let k = g.st[u]; k < g.st[u + 1]; k++) { const q = g.adj[k], i = q >> 1, v = q & 1 ? g.a[i] : g.b[i], c = g.cls[i] & 127, w = D[u] + g.len[i] * 0.1 / Math.max(3, g.spd[i] / 3.6 * (c === 0 ? 0.95 : 0.62)) + (c === 0 ? 0 : 2.5) + (c === 8 ? 25 : 0); if (w < D[v]) { D[v] = w; via[v] = q; H.push(w + hh(v), v); } } }
    if (goal < 0) return null; const seq = []; for (let v = goal; via[v] >= 0;) { const q = via[v]; seq.push(q); v = q & 1 ? g.b[q >> 1] : g.a[q >> 1]; if (seq.length > 20000) break; } seq.reverse();
    const T = g.meta.tiles, tileOf = (i) => { let a = 0, b = T.length - 1; while (a < b) { const m = (a + b + 1) >> 1; if (T[m][2] <= i) a = m; else b = m - 1; } return T[a]; }, packs = new Map(), need = new Map(); for (const q of seq) { const t = tileOf(q >> 1); need.set(t[0] + '_' + t[1], t); }
    await Promise.all([...need].map(async ([k]) => packs.set(k, await this.ctx.loadPack(`data/traffic/${k}.bin`)))); for (const [k, d] of packs) if (d && !d.off) { const [tx, tz] = k.split('_').map(Number); d.off = new Uint32Array(d.ep.length + 1); for (let i = 0; i < d.ep.length; i++) d.off[i + 1] = d.off[i] + d.ep[i]; d.X = undelta(d.px, 0.05, d.px.length); d.Z = undelta(d.pz, 0.05, d.pz.length); d.Y = undelta(d.py, 0.02, d.py.length); d.x0 = tx * TILE; d.z0 = tz * TILE; }
    const pts = [], steps = []; let len = 0, last = null, ph = null; for (const q of seq) { const i = q >> 1, t = tileOf(i), d = packs.get(t[0] + '_' + t[1]); if (!d) continue; const j = i - t[2], a = d.off[j], b = d.off[j + 1], P = []; for (let k = a; k < b; k++) P.push([d.x0 + d.X[k], d.Y[k], d.z0 + d.Z[k]]); if (q & 1) P.reverse(); const nm = d.meta.names[d.en[j]] || last?.name || '', h0 = Math.atan2(P[1][0] - P[0][0], -(P[1][2] - P[0][2]));
      if (!last || nm !== last.name) { const dh = ph == null ? 0 : Math.atan2(Math.sin(h0 - ph), Math.cos(h0 - ph)); steps.push(last = { name: nm, dist: 0, turn: ph == null ? 'start' : dh > 0.5 ? 'right' : dh < -0.5 ? 'left' : 'straight', x: P[0][0], z: P[0][2] }); } last.dist += g.len[i] * 0.1; len += g.len[i] * 0.1; const m = P.length; ph = Math.atan2(P[m - 1][0] - P[m - 2][0], -(P[m - 1][2] - P[m - 2][2])); for (const p of P) { const l = pts[pts.length - 1]; if (!l || Math.hypot(l[0] - p[0], l[2] - p[2]) > 0.3) pts.push(p); } }
    return { points: pts, length: len, duration: D[goal], steps };
  }
}
const PH = [0, 1].flatMap(p => ['g', 'y', 'r'].map(s => ({ phase: p, state: s, left: 0 })));
const ca = [0, 0, 0, 0, 0], cb = [0, 0, 0, 0, 0], cross = (p, i, q, j) => { const ax = p[i], az = p[i + 1], bx = p[i + 3], bz = p[i + 4], cx = q[j], cz = q[j + 1], dx = q[j + 3], dz = q[j + 4], o = (x1, z1, x2, z2, x3, z3) => (x2 - x1) * (z3 - z1) - (z2 - z1) * (x3 - x1); return o(ax, az, bx, bz, cx, cz) * o(ax, az, bx, bz, dx, dz) < 0 && o(cx, cz, dx, dz, ax, az) * o(cx, cz, dx, dz, bx, bz) < 0; };
class Heap { constructor() { this.k = []; this.v = []; this.n = 0; this.key = 0; } push(k, v) { let i = this.n++; while (i > 0) { const p = (i - 1) >> 1; if (this.k[p] <= k) break; this.k[i] = this.k[p]; this.v[i] = this.v[p]; i = p; } this.k[i] = k; this.v[i] = v; } pop() { const r = this.v[0]; this.key = this.k[0]; const k = this.k[--this.n], v = this.v[this.n]; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= this.n) break; if (c + 1 < this.n && this.k[c + 1] < this.k[c]) c++; if (this.k[c] >= k) break; this.k[i] = this.k[c]; this.v[i] = this.v[c]; i = c; } this.k[i] = k; this.v[i] = v; return r; } }
