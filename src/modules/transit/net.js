// Routes, paths and timetables (public/data/transit/net.bin, built by pipeline/build_transit.py).
import { TYPES } from './types.js';
const DWELL = { streetcar: 15, bus: 10, subway: 24, lrt: 20, go: 60, up: 50, via: 90, freight: 0 }, VM = { streetcar: 10.5, bus: 11.5, subway: 19, lrt: 14, go: 30, up: 30, via: 32, freight: 16 }, ACC = { go: 0.5, up: 0.6, via: 0.4, freight: 0.12, subway: 0.9, lrt: 0.9 };
/** trapezoid motion: distance covered after u of T seconds over D metres with acceleration a */
export function move(D, T, a, u) { if (u <= 0) return 0; if (u >= T) return D; const q = a * a * T * T - 4 * a * D; if (q <= 0) { const k = u / T; return D * k * k * (3 - 2 * k); } const v = (a * T - Math.sqrt(q)) / 2, t = v / a; return u < t ? a * u * u / 2 : u > T - t ? D - a * (T - u) ** 2 / 2 : v * (u - t / 2); }
export class Leg {
  constructor(d, D, Y, F) {
    const n = this.n = d.n, o = d.o, x = this.x = new Float32Array(n), z = this.z = new Float32Array(n), y = this.y = new Float32Array(n), s = this.s = new Float32Array(n); this.f = F.subarray(o, o + n); let a = d.base[0], b = d.base[1];
    for (let i = 0; i < n; i++) { a += D[(o + i) * 2]; b += D[(o + i) * 2 + 1]; x[i] = a / 100; z[i] = b / 100; y[i] = Y[o + i] / 100; s[i] = i ? s[i - 1] + Math.hypot(x[i] - x[i - 1], z[i] - z[i - 1]) : 0; }
    this.len = s[n - 1]; this.closed = !!d.closed; this.d = d; this.sig = d.sig || [];
  }
  idx(s) { let a = 0, b = this.n - 2; const S = this.s; while (a < b) { const m = (a + b + 1) >> 1; if (S[m] <= s) a = m; else b = m - 1; } return a; }
  /** out: x,y,z,dx,dz,flag */
  at(s, o) { if (this.closed) s = ((s % this.len) + this.len) % this.len; const i = this.idx(s), L = Math.max(1e-3, this.s[i + 1] - this.s[i]), u = (s - this.s[i]) / L, X = this.x, Z = this.z, Y = this.y; o.dx = (X[i + 1] - X[i]) / L; o.dz = (Z[i + 1] - Z[i]) / L; const w = u < 0 ? 0 : u > 1 ? 1 : u; o.x = X[i] + (X[i + 1] - X[i]) * u; o.z = Z[i] + (Z[i + 1] - Z[i]) * u; o.y = Y[i] + (Y[i + 1] - Y[i]) * w; o.f = this.f[i]; return o; }
  /** speed limits from curvature, made on first use */
  get vc() { if (this._v) return this._v; const n = this.n, v = this._v = new Float32Array(n).fill(99), A = {}, B = {}; for (let i = 0; i < n; i++) { this.at(this.s[i] - 5, A); this.at(this.s[i] + 5, B); const c = Math.abs(A.dx * B.dz - A.dz * B.dx); if (c > 0.04) v[i] = Math.max(2.6, Math.sqrt(0.9 * 10 / Math.asin(Math.min(1, c)))); } return v; }
}
export class Route {
  constructor(r, D, Y, F) {
    Object.assign(this, { id: r.id, short: r.id, name: r.name, mode: r.mode, colour: r.color, color: r.color, head: r.head, veh: r.veh, guest: r.guest }); this.legs = r.legs.map(l => new Leg(l, D, Y, F)); this.type = TYPES[r.veh]; this.acc = ACC[r.mode] || 1.05;
    const T = this.type.length, mid = !['streetcar', 'bus'].includes(r.mode), ev = this.ev = [], vm = VM[r.mode], dw = DWELL[r.mode], need = (D) => { const v = Math.min(vm, Math.sqrt(D * this.acc)); return D / v + v / this.acc + (r.mode === 'streetcar' || r.mode === 'bus' ? D / 55 : 0); }; let t = 0, prev = null, shift = 0;
    r.legs.forEach((l, k) => {
      const L = this.legs[k], E = l.stops.map(q => ({ leg: k, name: q[1], s: Math.min(L.len, mid ? Math.max(T, q[0] + T / 2) : q[0]), px: q[2], pz: q[3], lat: q[4], ta: q[6], td: q[7] })); if (!L.closed) { if (!E.length || E[0].s > T + 60) E.unshift({ leg: k, s: Math.min(T, L.len), pass: 1 }); if (E.at(-1).s < L.len - 60) E.push({ leg: k, s: L.len, pass: 1 }); }
      for (const e of E) { const wrap = !prev || prev.leg !== k, d = wrap ? 0 : e.s - prev.s; if (!wrap && d < 2) continue; const min = prev ? wrap ? 40 : prev.d + need(d) - t : 0; e.a = Math.max(t + min, e.ta != null ? e.ta + shift : 0); if (e.ta != null) shift = Math.max(0, e.a - e.ta); e.d = e.a + (e.pass ? 5 : wrap && mid ? dw * 2.5 : dw) + (e.ta != null ? Math.min(40, Math.max(0, e.td - e.ta)) : 0); if (wrap && prev) { e.a = prev.d + 30; e.d = e.a + dw * 2; } t = e.d; prev = e; ev.push(e); }
    });
    const f = ev[0], l = ev.at(-1); this.period = Math.max(r.legs[0].period || 0, l && f ? l.d + (this.legs[0].closed ? need(this.legs[0].len - l.s + f.s) + 60 : 40) : 600); this.n = Math.max(1, Math.round(this.period / r.head)); this.turn = r.legs[0].turn ?? 1e9; this.signs = [r.legs[0].sign, r.legs[1]?.sign ?? r.legs[0].sign2 ?? r.legs[0].sign];
  }
  headsign(leg, s) { return this.legs.length > 1 ? this.signs[leg] : this.signs[s > this.turn ? 1 : 0]; }
  /** timetable state at tau seconds: o.{i (event being served or next), leg, s, dwell (seconds into dwell or -1), left, v} */
  state(tau, o) {
    const E = this.ev, n = E.length, P = this.period; tau = ((tau % P) + P) % P; let a = 0, b = n - 1; if (tau < E[0].a) { const p = E[n - 1], e = E[0], T = P - p.d + e.a, u = tau + P - p.d, L = this.legs[0]; o.i = 0; o.dwell = -1; o.leg = 0; if (L.closed) { o.s = p.s + move(L.len - p.s + e.s, T, this.acc, u); if (o.s >= L.len) o.s -= L.len; } else o.s = e.s; return o; }
    while (a < b) { const m = (a + b + 1) >> 1; if (E[m].a <= tau) a = m; else b = m - 1; } const e = E[a]; if (tau <= e.d || (a === n - 1 && !this.legs[0].closed)) { o.i = a; o.leg = e.leg; o.s = e.s; o.dwell = tau - e.a; o.left = e.d - tau; return o; }
    if (a === n - 1) { const f = E[0], L = this.legs[0]; o.i = 0; o.leg = 0; o.dwell = -1; o.s = e.s + move(L.len - e.s + f.s, P - e.d + f.a, this.acc, tau - e.d); if (o.s >= L.len) o.s -= L.len; return o; }
    const f = E[a + 1]; o.i = a + 1; o.dwell = -1; if (f.leg !== e.leg) { o.leg = e.leg; o.s = e.s; return o; } o.leg = e.leg; o.s = e.s + move(f.s - e.s, f.a - e.d, this.acc, tau - e.d); return o;
  }
  /** inverse for a running vehicle: tau at which the timetable has it between stop i-1 and i at s */
  tauAt(i, s) { const E = this.ev, n = E.length, f = E[i], e = E[(i + n - 1) % n], L = this.legs[f.leg]; let D = f.s - e.s, x = s - e.s; if (i === 0) { D += L.len; if (x < 0) x += L.len; } const T = f.a - e.d + (i === 0 ? this.period : 0); let a = 0, b = T; for (let k = 0; k < 18; k++) { const m = (a + b) / 2; move(D, T, this.acc, m) < x ? a = m : b = m; } return e.d + a; }
}
export async function loadNet(ctx) { const p = await ctx.loadPack('data/transit/net.bin'); if (!p) return null; return p.meta.routes.map(r => new Route(r, p.d, p.y, p.f)); }
