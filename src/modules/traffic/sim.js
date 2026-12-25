// Microscopic traffic around the camera: IDM car following, signal / stop-sign / yield right of way through reserved turn curves, lane changes, obstacles.
import { clamp, lerp, rng } from '../../core/util.js';
import { RANK } from './network.js';
import { MIX, pickType, pickColor, TYPES } from './types.js';
// vehicles per km and lane by class: [night, midday, rush]
const DENS = [[3, 17, 34], [2, 14, 26], [1.6, 12, 19], [1.2, 9, 15], [0.5, 5, 8], [0.12, 1.1, 1.6], [0.2, 1.8, 2.6], [0, 0.4, 0.6], [0, 0, 0]];
/** 0..1 intensity of [night, midday, rush] for the hour of day */
export function demand(t, weekend = false) { const g = (c, w) => Math.exp(-(((t - c) / w) ** 2)), rush = weekend ? 0 : Math.min(1, g(8.3, 1.3) + g(17.2, 1.7)), day = clamp((t - 5) / 2.5) * clamp((24.6 - t) / 5); return { night: 1 - day, day: day * (1 - rush), rush: rush * day }; }
const o1 = [0, 0, 0, 0, 0], o2 = [0, 0, 0, 0, 0];

export class Sim {
  constructor(net, ctx) {
    this.net = net; this.ctx = ctx; this.cars = []; this.free = []; this.active = new Set(); this.r = rng(20261224); this.max = 200; this.R = 420; this.cx = this.cz = 1e9; this.cand = null; this.candV = -1; this.t = 0; this.fr = { hide: () => true }; this.id = 1; this.obst = []; this.nObst = 0; this.cell = new Map(); this.focus = null;
    this.hidden = () => true;        // (x,y,z,dist) => may something appear or vanish here unseen?
  }
  // ---- population
  candidates(x, z) {
    if (this.cand && this.candV === this.net.version && Math.hypot(x - this.cx, z - this.cz) < 50 && this.candR === this.R && Math.abs(this.candT - this.ctx.env.time) < 0.25) return; this.cx = x; this.cz = z; this.candV = this.net.version; this.candR = this.R; this.candT = this.ctx.env.time;
    const d = demand(this.ctx.env.time), L = [], W = []; let w = 0; this.net.edgesNear(x, z, this.R, (e) => { if (e.L < 8) return; const m = (e.n >> 1) * 3, q = Math.hypot(e.p[m] - x, e.p[m + 1] - z) - e.L / 2; if (q > this.R) return; const D = DENS[e.cls], k = (D[0] * d.night + D[1] * d.day + D[2] * d.rush) * (e.fl & 4 ? 0.6 : 1); if (!k) return; for (let s = 0; s < 2; s++) for (let i = 0; i < (s ? e.lb : e.lf); i++) { const l = this.net.lane(e, s, i); if (l.L < 6) continue; const f = q > this.R * 0.6 ? 0.8 : 1; w += k * l.L / 1000 * f * (i === l.n - 1 && l.n > 1 && e.cls > 1 ? 0.75 : 1); L.push(l); W.push(w); } });
    this.cand = L; this.W = W; this.want = Math.min(this.max, Math.round(w));
  }
  spawnAt(l, s, type, color) {
    const T = type ?? pickType(this.r(), l.edge.cls, this.ctx.env.time), D = TYPES[T], len = D.length; if (l.conn || s < len / 2 || s > l.L - 1) return null; const C = l.cars; let k = 0; while (k < C.length && C[k].s > s) k++; const f = C[k - 1], b = C[k], v = l.spd * lerp(0.55, 0.95, this.r()); if (f && f.s - f.len / 2 - s - len / 2 < 4 + v * 0.8) return null; if (b && s - len / 2 - b.s - b.len / 2 < 4 + b.v * 0.9) return null;
    const c = this.free.pop() || new Vehicle(); c.init(this, l, s, T, len, D.width, color ?? pickColor(T, this.r), v); if (l.stop && s < l.stop.s && this.net.light(l.stop.sig, l.stop.ph) !== 'g') c.v = Math.min(v, Math.sqrt(3 * Math.max(0, l.stop.s - s - len / 2 - 1)));
    C.splice(k, 0, c); this.active.add(l); this.cars.push(c); c.pose(0, true); return c;
  }
  remove(c) { const i = this.cars.indexOf(c); if (i < 0) return; this.cars[i] = this.cars[this.cars.length - 1]; this.cars.pop(); const C = c.lane.cars, k = C.indexOf(c); if (k >= 0) C.splice(k, 1); c.release(); c.alive = false; c.ref++; this.free.push(c); }
  clear() { while (this.cars.length) this.remove(this.cars[this.cars.length - 1]); }
  populate(x, z, all) {
    this.candidates(x, z); const L = this.cand; if (!L.length) return; let n = all ? this.want * 6 : 5; const tot = this.W[this.W.length - 1];
    while (n-- > 0 && this.cars.length < this.want) { const q = this.r() * tot; let a = 0, b = L.length - 1; while (a < b) { const m = (a + b) >> 1; if (this.W[m] < q) a = m + 1; else b = m; } const l = L[a]; if (l.edge.dead) { this.cand = null; return; } const s = this.r() * l.L; l.h = 0; l.at(s, o1); const d = Math.hypot(o1[0] - x, o1[1] - z); if (d > this.R || (!all && (d < 25 || !this.hidden(o1[0], o1[2] + 1, o1[1], d)))) continue; this.spawnAt(l, s); }
  }
  cull(x, z) {
    for (let i = this.cars.length - 1; i >= 0; i--) { const c = this.cars[i], d = Math.hypot(c.x - x, c.z - z); if (c.lane.edge.dead || c.lane.dead || d > this.R * 1.2 || (c.stuck > 25 && this.hidden(c.x, c.y + 1, c.z, d)) || (this.cars.length > this.want * 1.12 + 3 && d > 50 && this.hidden(c.x, c.y + 1, c.z, d))) this.remove(c); }
  }

  // ---- right of way
  /** may c enter turn curve q now? */
  gate(c, l, q) {
    const net = this.net, B = q.B, last = B.cars[B.cars.length - 1]; if (last && last.v < 2.5 && last.s - last.len / 2 < c.len + 1.5 && last !== c) return false;      // do not block the box
    if (B.L < 22) for (const u of q.users) if (u !== c) return false;
    const K = net.conflicts(q); if (!K.length) return true; const st = l.stop, sig = st?.sig, green = sig ? net.light(sig, st.ph) : null, rtor = sig && c.rtor, ctl = sig || l.ctl === 4 ? 4 : l.ctl;
    for (const k of K) {
      const o = k.c; for (const u of o.users) { if (u === c) continue; if (u.lane === o && u.s - u.len / 2 > k.so + 1.2) continue; if (u.lane !== o && u.lane !== o.A) continue; if (o.B === B && u.lane === o && u.s > k.so + 1 && u.v > 2) continue; return false; }
      const A = o.A; let yields = false;
      if (ctl === 4) { if (rtor) yields = true; else if (q.turn === -1 && (!sig || green !== 'r') && o.turn >= 0) { const os = A.stop; yields = !os || net.light(os.sig, os.ph) !== 'r'; if (os && sig && os.sig === sig && os.ph !== st.ph) yields = false; } }
      else if (ctl === 1 || ctl === 2) yields = A.ctl === 0 || (A.ctl === ctl && o.turn === 0 && q.turn === -1);
      else if (ctl === 3) { const f = A.cars[0]; if (f && f.wait > 0 && A.L - f.s - f.len / 2 < 4 && f.arrive < c.arrive - 0.01 && f.next === o) return false; }
      else if (ctl === 0 && q.turn === -1 && o.turn >= 0 && A.ctl === 0) yields = true;
      if (yields && this.coming(A, o, k.so, q.turn === 1 ? 3.4 : 4.6, c)) return false;
    }
    return true;
  }
  /** is somebody on approach A about to use curve o within gap seconds? */
  coming(A, o, so, gap, c) {
    const f = A.cars.length ? this.lead(A, c) : null; if (f) { const d = A.L - f.s - f.len / 2; if (f.next === o || !f.next) { const st = A.stop, held = st && f.s + f.len / 2 < st.s + 0.5 && this.net.light(st.sig, st.ph) === 'r'; if (!held && (d + so * 0.5) / Math.max(f.v, d < 6 ? 1.5 : 0.8) < gap && !(f.v < 0.5 && f.wait > 1.5)) return true; } return false; }
    if (A.L < 35) { const N = this.net.nodes.get(A.from); if (N) for (const q of N.conns.values()) if (q.B === A) for (const u of q.cars) if ((q.L - u.s + A.L) / Math.max(u.v, 1) < gap) return true; } return false;
  }
  lead(A, c) { for (const f of A.cars) if (f !== c && f.s < A.L) return f; return null; }

  // ---- obstacles: people on the road, the player, streetcars. Filled by index.js each frame: {x,z,r,vx,vz}
  addObstacle(x, z, r, vx = 0, vz = 0) { const o = this.obst[this.nObst] || (this.obst[this.nObst] = { x: 0, z: 0, r: 0, vx: 0, vz: 0 }); this.nObst++; o.x = x; o.z = z; o.r = r; o.vx = vx; o.vz = vz; }
  obstacles() {
    if (!this.nObst) return; const G = this.cell; for (const l of G.values()) l.length = 0; for (const c of this.cars) { const k = (Math.floor(c.x / 32) + 2048) * 4096 + Math.floor(c.z / 32) + 2048; let l = G.get(k); if (!l) G.set(k, l = []); l.push(c); }
    for (let n = 0; n < this.nObst; n++) { const o = this.obst[n], i = Math.floor(o.x / 32) + 2048, j = Math.floor(o.z / 32) + 2048; for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) { const l = G.get(a * 4096 + b); if (l) for (const c of l) { const dx = o.x - c.x, dz = o.z - c.z, f = dx * c.dx + dz * c.dz; if (f < 0 || f > 34) continue; c.sample(f, o2); const lt = Math.abs((o.x - o2[0]) * -o2[4] + (o.z - o2[1]) * o2[3]), vl = Math.abs(o.vx * -o2[4] + o.vz * o2[3]); if (lt > c.wid / 2 + o.r + 0.25 + Math.min(1.2, vl * 0.8)) continue; const g = f - c.len / 2 - o.r; if (g < c.og) { c.og = Math.max(0.1, g); c.ov = Math.max(0, o.vx * o2[3] + o.vz * o2[4]); } } } }
  }

  step(dt) {
    this.t += dt; const net = this.net; for (const c of this.cars) { c.og = 1e9; c.ov = 0; } this.obstacles();
    for (const l of this.active) { if (!l.cars.length) { this.active.delete(l); continue; } const C = l.cars; for (let k = 0; k < C.length; k++) this.think(C[k], l, k ? C[k - 1] : null, dt); }
    for (let i = this.cars.length - 1; i >= 0; i--) { const c = this.cars[i]; c.move(dt); if (c.gone) this.remove(c); } void net;
  }
  think(c, l, f, dt) {
    const net = this.net, v = c.v; let v0 = l.spd * c.k0, gap = 1e9, dv = 0; if (!l.conn && l.edge.cls === 0) v0 = Math.min(v0, l.spd * c.k0 * (0.94 + 0.1 * (l.n - 1 - l.i)));
    const front = c.s + c.len / 2, stopAt = (d) => { const g = Math.max(0.05, d); if (g < gap) { gap = g; dv = v; } };
    if (f) { gap = f.s - f.len / 2 - front; dv = v - f.v; } if (c.og < gap) { gap = c.og; dv = v - c.ov; }
    // look along the planned path
    let d = l.L - front, cur = l, nx = c.next, look = Math.max(30, v * v / 3.6 + 12), hop = 0; if (!l.conn && l.stop && c.pass !== l) { const st = l.stop, q = st.s - front; if (q < -0.8) c.pass = l; else if (q < look) { const g = net.light(st.sig, st.ph); if (g === 'r' || (g === 'y' && q > v * v / 6.4)) { if (nx?.turn === 1 && c.wait > 1.4 && q < 3 && g === 'r') c.rtor = true; if (!(c.rtor && nx?.turn === 1)) stopAt(q + 0.3); } else c.rtor = false; } }
    if (!f || l.conn) while (d < look && hop < 5) {
      if (!cur.conn) { if (!nx) { stopAt(d + 6); break; }
        if (c.grant !== nx || cur !== l) { if (cur === l && d < Math.max(7, v * v / 4.4 + 5)) { const must = l.ctl === 1 || l.ctl === 3 || (l.ctl === 2 && false) || c.rtor; if (d < 3.2 && v < 0.6 && !c.arrive) c.arrive = this.t; if ((!must || (c.arrive && this.t - c.arrive > c.pause) ) && this.gate(c, l, nx)) { c.grant = nx; nx.users.add(c); } else stopAt(d - 0.2); } else if (cur === l) stopAt(d + 0.5 + (l.ctl === 0 || l.ctl === 4 ? 14 : 0)); else if (cur.ctl === 1 || cur.ctl === 3) stopAt(d); else if (cur.stop) { const q = d - (cur.L - cur.stop.s), g = net.light(cur.stop.sig, cur.stop.ph); if (g !== 'g') stopAt(q + 0.3); } if (gap <= d) break; }
        const vc = nx.spd * (nx.turn ? 1 : c.k0), lim = Math.sqrt(vc * vc + 3.4 * Math.max(0, d)); if (lim < v0) v0 = lim; const C = nx.cars, u = C[C.length - 1]; if (u && u !== c) { const g = d + u.s - u.len / 2; if (g < gap) { gap = g; dv = v - u.v; } break; }
        for (const s of cur.nexts || []) if (s.lane !== nx) { const S = s.lane.cars, w = S[S.length - 1]; if (w && w !== c && w.s < w.len / 2 + 3.5) { const g = d + w.s - w.len / 2; if (g < gap) { gap = g; dv = v - w.v; } } }
        d += nx.L; cur = nx; nx = null;
      } else { const B = cur.B, C = B.cars, u = C[C.length - 1]; if (u && u !== c) { const g = d + u.s - u.len / 2; if (g < gap) { gap = g; dv = v - u.v; } break; } if (B.spd * c.k0 < v0) v0 = Math.max(B.spd * c.k0, Math.min(v0, Math.sqrt(B.spd * B.spd + 3 * Math.max(0, d)))); d += B.L; cur = B; nx = cur === c.after ? c.next2 : null; if (cur !== c.after) break; }
      hop++;
    }
    const s0 = c.s0, sS = s0 + Math.max(0, v * c.T + v * dv / (2 * Math.sqrt(c.am * 2.2))), r = v / Math.max(1, v0), fr = v > v0 ? -clamp((v - v0) * 0.9, 0, 3) : c.am * (1 - r * r * r * r); let a = gap < 1e8 ? Math.min(fr, c.am * (1 - (sS / Math.max(0.3, gap)) ** 2)) : fr; a = clamp(a, -8, c.am);
    c.a += (a - c.a) * Math.min(1, dt * (a < c.a ? 9 : 3.5)); if (v < 0.15 && a <= 0.02) { c.a = Math.min(0, c.a); } c.gap = gap; if (v < 0.4) { c.wait += dt; c.stuck += dt; } else { c.wait = v > 1.5 ? 0 : c.wait; c.stuck = v > 2 ? 0 : c.stuck; }
    if (l.stop && c.pass !== l && c.stuck > 0) c.stuck = Math.min(c.stuck, 12);
    // lane change
    if (!l.conn && l.n > 1 && (c.lc -= dt) < 0) { c.lc = 1 + this.r() * 1.5; if (Math.abs(c.lat) < 0.2 && c.s > 14 && l.L - c.s > 38 && v > 2 && (gap < v * 2.4 + 8 && dv > -0.5 || this.r() < 0.02)) { const base = c.am * (1 - r ** 4 - (sS / Math.max(1, gap)) ** 2); let best = null, bg = base + 0.35; for (const j of [l.i - 1, l.i + 1]) { if (j < 0 || j >= l.n) continue; const m = l.edge.lanes[l.dir][j], s = c.s * m.L / l.L, C = m.cars; let k = 0; while (k < C.length && C[k].s > s) k++; const F = C[k - 1], B = C[k], gf = F ? F.s - F.len / 2 - s - c.len / 2 : 200, gb = B ? s - c.len / 2 - B.s - B.len / 2 : 200; if (gf < 5 + v * 0.7 || gb < 5 + Math.max(0, B ? (B.v - v) * 2.5 : 0) + (B ? B.v * 0.6 : 0)) continue; const q = s0 + v * c.T + (F ? v * (v - F.v) / 4 : 0), acc = c.am * (1 - r ** 4 - (Math.max(s0, q) / gf) ** 2); if (acc > bg) { bg = acc; best = [m, s, k]; } } if (best) { const [m, s, k] = best; l.cars.splice(l.cars.indexOf(c), 1); m.cars.splice(k, 0, c); this.active.add(m); l.h = 0; l.at(c.s, o1); m.h = 0; m.at(s, o2); c.lat = (o1[0] - o2[0]) * -o2[4] + (o1[1] - o2[1]) * o2[3]; c.ind = m.i > l.i ? 1 : -1; c.indT = 2.6; c.release(); c.lane = m; c.s = s; c.prev = null; c.plan(); } } }
  }
}

export class Vehicle {
  constructor() { this.ref = 0; this.id = 0; this.position = { x: 0, y: 0, z: 0 }; this.dims = null; }
  init(sim, lane, s, type, len, wid, color, v) {
    this.sim = sim; this.id = sim.id++; this.lane = lane; this.s = s; this.type = type; this.dims = TYPES[type]; this.len = len; this.wid = wid; this.color = color; this.v = v; this.a = 0; const r = sim.r, big = len > 7; this.k0 = big ? 0.86 + 0.1 * r() : 0.92 + 0.26 * r(); this.T = 1.05 + 0.7 * r(); this.s0 = 1.7 + 1.1 * r(); this.am = big ? 1.1 : 1.5 + 0.9 * r(); this.pause = 0.7 + r();
    this.lat = 0; this.prev = null; this.next = this.next2 = this.after = null; this.grant = null; this.held = []; this.pass = null; this.rtor = false; this.wait = 0; this.stuck = 0; this.arrive = 0; this.lc = r() * 3; this.ind = 0; this.indT = 0; this.gone = false; this.alive = true; this.spin = r() * 6; this.steer = 0; this.pitch = this.roll = this.pv = this.rv = 0; this.yaw = 0; this.y = NaN; this.og = 1e9; this.ov = 0; this.seed = r(); this.driver = 1; this.drivable = !TYPES[type].service; this.brake = 0; this.gap = 1e9; this.dirt = r() * r(); this.dx = 0; this.dz = -1; this.plan();
  }
  get speed() { return this.v; }
  pick(l) { const N = this.sim.net.next(l); if (!N.length) return null; let w = 0; for (const q of N) w += q.w; let r = this.sim.r() * w; for (const q of N) if ((r -= q.w) <= 0) return q; return N[N.length - 1]; }
  plan() { const q = this.pick(this.lane); this.next = q ? q.lane : null; this.after = q ? q.to : null; const n = this.after && this.pick(this.after); this.next2 = n ? n.lane : null; this.after2 = n ? n.to : null; this.arrive = 0; this.rtor = false; }
  release() { if (this.grant) { this.grant.users.delete(this); this.grant = null; } for (const c of this.held) c.users.delete(this); this.held.length = 0; }
  /** path point f metres ahead of (or behind) the vehicle centre */
  sample(f, o) { let l = this.lane, s = this.s + f; if (s > l.L) { if (l.conn) { s -= l.L; l = l.B; } else if (this.next) { s -= l.L; l = this.next; if (s > l.L) { s -= l.L; l = l.B; } } } else if (s < 0) { let p = this.prev; if (p) { s += p.L; if (s < 0 && this.prev2) { p = this.prev2; s += p.L; } l = p; } } return l.at(s, o); }
  move(dt) {
    this.v = Math.max(0, this.v + this.a * dt); if (this.v < 0.05 && this.a < 0.05) this.v = 0; const ds = this.v * dt; this.s += ds; this.spin = (this.spin + ds / this.dims.wheelRadius) % 6.283185; let l = this.lane, n = 0;
    while (this.s > l.L && n++ < 4) { const q = l.conn ? l.B : this.next; if (!q || q.dead || (q.edge && q.edge.dead)) { this.gone = true; return; } const C = l.cars, i = C.indexOf(this); if (i >= 0) C.splice(i, 1); this.s -= l.L; this.prev2 = this.prev; this.prev = l; this.lane = q; q.cars.push(this); this.sim.active.add(q);
      if (q.conn) { if (this.grant !== q) { q.users.add(this); if (this.grant) this.grant.users.delete(this); } this.held.push(q); this.grant = null; this.arrive = 0; this.rtor = false; } else { this.next = this.next2; this.after = this.after2; if (!this.next || this.next.A !== q || this.next.dead) { const p = this.pick(q); this.next = p ? p.lane : null; this.after = p ? p.to : null; } const p = this.after && this.pick(this.after); this.next2 = p ? p.lane : null; this.after2 = p ? p.to : null; } l = q; }
    if (this.held.length && !l.conn && this.s > this.len / 2 + 0.6) { for (const c of this.held) c.users.delete(this); this.held.length = 0; }
    this.lat *= Math.exp(-dt * 1.15 * clamp(this.v / 5, 0, 1)); if (Math.abs(this.lat) < 0.01) this.lat = 0; if (this.indT > 0) this.indT -= dt; this.pose(dt, false);
  }
  /** light bits for the renderer */
  signals() { if (this.indT > 0) return this.ind; const l = this.lane, q = l.conn ? l : this.next; if (!q || !q.turn) return 0; return l.conn || l.L - this.s < 38 ? q.turn : 0; }
  pose(dt, snap) {
    const wb = this.dims.wheelbase / 2, H = this.sim.height; this.sample(wb, o1); const fx = o1[0] - o1[4] * this.lat, fz = o1[1] + o1[3] * this.lat, fy = H(this, o1), hx = o1[3], hz = o1[4]; this.sample(-wb, o2); const bx = o2[0] - o2[4] * this.lat, bz = o2[1] + o2[3] * this.lat, by = H(this, o2), dx = fx - bx, dz = fz - bz, L = Math.hypot(dx, dz) || 1;
    const yaw = Math.atan2(dx, -dz), st = Math.atan2((dx * hz - dz * hx) / L, (dx * hx + dz * hz) / L); this.steer += (clamp(-st - (this.lat * 0.12 * (this.v > 1 ? 1 : 0)), -0.6, 0.6) - this.steer) * (snap ? 1 : Math.min(1, dt * 8)); const y = (fy + by) / 2, gp = Math.atan2(fy - by, L);
    if (snap || !(this.y === this.y)) { this.y = y; this.grade = gp; } else { const k = 1 - Math.exp(-dt * 14); this.y += (y - this.y) * k; this.grade += (gp - this.grade) * k; } let w = yaw - this.yaw; w = Math.atan2(Math.sin(w), Math.cos(w)); const lat = snap ? 0 : clamp(w / Math.max(dt, 1e-3), -1.5, 1.5) * this.v; this.yaw = yaw; this.x = (fx + bx) / 2; this.z = (fz + bz) / 2; this.dx = dx / L; this.dz = dz / L; const p = this.position; p.x = this.x; p.y = this.y; p.z = this.z;
    if (!snap) { const soft = this.len > 7 ? 0.6 : 1, tp = clamp(-this.a * 0.006 * soft, -0.02, 0.035), tr = clamp(lat * 0.008 * soft, -0.045, 0.045); this.pv += ((tp - this.pitch) * 60 - this.pv * 9) * dt; this.pitch += this.pv * dt; this.rv += ((tr - this.roll) * 60 - this.rv * 9) * dt; this.roll += this.rv * dt; const b = this.a < -0.5 || (this.v < 0.3 && this.a <= 0.05); this.brake = b ? 0.25 : this.brake - dt; }
  }
}
void RANK; void MIX;
