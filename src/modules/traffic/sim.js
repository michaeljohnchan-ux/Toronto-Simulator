// Microscopic traffic around the camera: IDM car following, signal / stop-sign / yield right of way through reserved turn curves, lane changes, obstacles.
import { clamp, lerp, rng } from '../../core/util.js';
import { RANK } from './network.js';
import { MIX, pickType, pickColor, TYPES } from './types.js';
// vehicles per km and lane by class: [night, midday, rush]
const DENS = [[3, 17, 34], [2, 14, 26], [1.6, 12, 19], [1.2, 9, 15], [0.5, 5, 8], [0.12, 1.1, 1.6], [0.2, 1.8, 2.6], [0, 0.4, 0.6], [0, 0, 0]];
/** 0..1 intensity of [night, midday, rush] for the hour of day */
export function demand(t, weekend = false) { const g = (c, w) => Math.exp(-(((t - c) / w) ** 2)), rush = weekend ? 0 : Math.min(1, g(8.3, 1.3) + g(17.2, 1.7)), day = clamp((t - 5) / 2.5) * clamp((24.6 - t) / 5); return { night: 1 - day, day: day * (1 - rush), rush: rush * day }; }
const CURB = { taxi: 0.03, taxi2: 0.03, van: 0.014, boxtruck: 0.02 };      // chance per second to pull over: fares and deliveries
const o1 = [0, 0, 0, 0, 0], o2 = [0, 0, 0, 0, 0], NONE = [];

export class Sim {
  constructor(net, ctx) {
    this.net = net; this.ctx = ctx; this.cars = []; this.free = []; this.active = new Set(); this.r = rng(20261224); this.max = 200; this.R = 420; this.cx = this.cz = 1e9; this.cand = null; this.candV = -1; this.t = 0; this.fr = { hide: () => true }; this.id = 1; this.obst = []; this.nObst = 0; this.holds = []; this.onHonk = null; this.cell = new Map(); this.focus = null;
    this.surface = null;      // (x, z, ref, bridge) => drawn height; null: use the graph's
    this.hidden = () => true;        // (x,y,z,dist) => may something appear or vanish here unseen?
  }
  // ---- population
  candidates(x, z) {
    if (this.cand && this.candV === this.net.version && Math.hypot(x - this.cx, z - this.cz) < 50 && this.candR === this.R && Math.abs(this.candT - this.ctx.env.time) < 0.25) return; this.cx = x; this.cz = z; this.candV = this.net.version; this.candR = this.R; this.candT = this.ctx.env.time;
    const d = demand(this.ctx.env.time), L = [], W = []; let w = 0; this.net.edgesNear(x, z, this.R, (e) => { if (e.L < 8) return; const m = (e.n >> 1) * 3, q = Math.hypot(e.p[m] - x, e.p[m + 1] - z) - e.L / 2; if (q > this.R) return; const D = DENS[e.cls], k = (D[0] * d.night + D[1] * d.day + D[2] * d.rush) * (e.fl & 4 ? 0.6 : 1); if (!k) return; for (let s = 0; s < 2; s++) if (!this.net.trap?.has(e.gid * 2 + s)) for (let i = 0; i < (s ? e.lb : e.lf); i++) { const l = this.net.lane(e, s, i); if (l.L < 6) continue; const f = q > this.R * 0.6 ? 0.8 : 1; w += k * l.L / 1000 * f * (i === l.n - 1 && l.n > 1 && e.cls > 1 ? 0.75 : 1); L.push(l); W.push(w); } });
    this.cand = L; this.W = W; this.want = Math.min(this.max, Math.round(w));
  }
  spawnAt(l, s, type, color) {
    const T = type ?? pickType(this.r(), l.edge.cls, this.ctx.env.time), D = TYPES[T], len = D.length; if (l.conn || s < Math.max(len / 2, l.sbm + (l.sbm > 1 ? len : 0))) return null; let e = 1; for (const q of this.net.next(l)) e = Math.max(e, q.lane.sa + 2); if (s > l.L - e) return null; const C = l.cars; let k = 0; while (k < C.length && C[k].s > s) k++; const f = C[k - 1], b = C[k], v = l.spd * lerp(0.55, 0.95, this.r()); if (f && f.s - f.len / 2 - s - len / 2 < 4 + v * 0.8) return null; if (b && s - len / 2 - b.s - b.len / 2 < 4 + b.v * 0.9) return null;
    const c = this.free.pop() || new Vehicle(); c.init(this, l, s, T, len, D.width, color ?? pickColor(T, this.r), v); c.v = Math.min(v, Math.sqrt(3 * Math.max(0, (l.stop && s < l.stop.s ? l.stop.s : l.L - (c.next?.sa || 0)) - s - len / 2 - 1)));
    C.splice(k, 0, c); this.active.add(l); this.cars.push(c); c.pose(0, true); return c;
  }
  remove(c) { const i = this.cars.indexOf(c); if (i < 0) return; this.cars[i] = this.cars[this.cars.length - 1]; this.cars.pop(); const C = c.lane.cars, k = C.indexOf(c); if (k >= 0) C.splice(k, 1); c.release(); c.unghost(); c.alive = false; c.ref++; this.free.push(c); }
  clear() { while (this.cars.length) this.remove(this.cars[this.cars.length - 1]); }
  populate(x, z, all) {
    this.candidates(x, z); const L = this.cand; if (!L.length) return; let n = all ? this.want * 6 : 5; const tot = this.W[this.W.length - 1];
    while (n-- > 0 && this.cars.length < this.want) { const q = this.r() * tot; let a = 0, b = L.length - 1; while (a < b) { const m = (a + b) >> 1; if (this.W[m] < q) a = m + 1; else b = m; } const l = L[a]; if (l.edge.dead) { this.cand = null; return; } const s = this.r() * l.L; l.h = 0; l.at(s, o1); const d = Math.hypot(o1[0] - x, o1[1] - z); if (d > this.R || (!all && (d < 25 || !this.hidden(o1[0], o1[2] + 1, o1[1], d)))) continue; let free = true; for (let q = 0; q < this.nObst && free; q++) { const o = this.obst[q]; if (o.who === 2 && Math.abs(o.x - o1[0]) + Math.abs(o.z - o1[1]) < 12) free = false; } if (free) this.spawnAt(l, s); }      // never inside a streetcar
  }
  cull(x, z) {
    for (let i = this.cars.length - 1; i >= 0; i--) { const c = this.cars[i], d = Math.hypot(c.x - x, c.z - z); if (c.lane.edge.dead || c.lane.dead || d > this.R * 1.2 || (c.stuck > (c.next || c.lane.conn ? 25 : 1) && this.hidden(c.x, c.y + 1, c.z, d)) || (this.cars.length > this.want * 1.12 + 3 && d > 50 && this.hidden(c.x, c.y + 1, c.z, d))) this.remove(c); }
  }

  // ---- right of way
  /** may c enter turn curve q now? */
  gate(c, l, q) {
    const net = this.net, B = q.B, K = net.conflicts(q); if (q.free) return true;      // a plain joint, not a junction
    const last = B.cars[B.cars.length - 1]; if (last && last !== c && last.v < 2.5 && last.s - last.len / 2 < Math.max(c.len, q.sb) + 1.5) return false;      // do not block the box
    const stub = B.L < c.len + 5 || (B.stop && B.stop.s < c.len + 2) || (B.ctl === 4 && !B.stop && B.L < 30); if (!stub && !this.room(c, q, B)) return false;
    for (const u of B.cars) if (u !== c && u.s - u.len / 2 < q.sb + 1.5 && u.s + u.len / 2 > q.sb - c.len / 2 - 1 - u.v * 1.8) return false;      // somebody passes where this curve joins
    if (stub && !this.through(c, B)) return false;
    const st = l.stop, sig = st?.sig, green = sig ? net.light(sig, st.ph) : null, rtor = sig && c.rtor, ctl = sig || l.ctl === 4 ? 4 : l.ctl;
    for (const k of K) {
      if (k.zip) continue;
      const o = k.c; for (const u of o.users) { if (u === c) continue; if (u.lane === o && u.s - u.len / 2 > k.s1 + 1) continue; if (u.lane !== o && u.lane !== o.A && u.grant2 !== o) continue; return false; }
      const A = o.A; let yields = false;
      if (ctl === 4) { if (rtor) yields = true; else if (q.turn === -1 && (!sig || green !== 'r') && o.turn >= 0) { const os = A.stop; yields = !os || net.light(os.sig, os.ph) !== 'r'; if (os && sig && os.sig === sig && os.ph !== st.ph) yields = false; } }
      else if (ctl === 1 || ctl === 2) yields = A.ctl === 0 || (A.ctl === ctl && o.turn === 0 && q.turn === -1);
      else if (ctl === 3) { const f = A.cars[0]; if (f && f.wait > 0 && A.L - f.s - f.len / 2 < 4 && f.arrive < c.arrive - 0.01 && f.next === o) return false; }
      else if (ctl === 0 && q.turn === -1 && o.turn >= 0 && A.ctl === 0) yields = true;
      if (yields && this.coming(A, o, k.so, q.turn === 1 ? 3.4 : 4.6, c)) return false;
    }
    return true;
  }
  /** will c fit behind everybody who is in B or on the way into it, if the queue there stands? */
  room(c, q, B) {
    const C = B.cars, red = B.stop && this.net.light(B.stop.sig, B.stop.ph) !== 'g', f = C[0]; if (!red && (!f || f.v > 2.5 || C.every(u => u.v > 2.5))) return true; let e = f && f.v < 1 && !(B.stop && f.s > B.stop.s) ? f.s + f.len / 2 : B.stop ? B.stop.s : B.L;
    for (const u of C) if (!(B.stop && u.s > B.stop.s)) e -= u.len + 2.5; for (const o of B.into) for (const u of o.users) if (u !== c && u.lane !== B) e -= u.len + 2.5; return e - c.len > Math.min(q.sb, 8) - 1;
  }
  /** a stub inside a junction (median, split carriageway) is only entered when it can be left again */
  through(c, B) { if (B.stop && this.net.light(B.stop.sig, B.stop.ph) !== 'g') return B.stop.s > c.len + 1; const n = c.after === B ? c.next2 : null, C = n?.B; if (!C) return true; const u = C.cars[C.cars.length - 1]; if (n.cars.some(o => o !== c && o.v < 1.5)) return false; if (!this.gate(c, B, n)) return false; c.g2 = n; return !(u && u !== c && u.v < 4 && u.s - u.len / 2 < c.len + 1.5); }
  /** is somebody on approach A about to use curve o within gap seconds? */
  coming(A, o, so, gap, c) {
    const f = A.cars.length ? this.lead(A, c) : null; if (f) { const d = A.L - (f.next?.sa || 0) - f.s - f.len / 2; if (f.next === o || !f.next) { const st = A.stop, held = st && f.s + f.len / 2 < st.s + 0.5 && this.net.light(st.sig, st.ph) === 'r'; if (!held && (d + so * 0.5) / Math.max(f.v, d < 6 ? 1.5 : 0.8) < gap && !(f.v < 0.5 && f.wait > 1.5)) return true; } return false; }
    if (A.L < 35) { const N = this.net.nodes.get(A.from); if (N) for (const q of N.conns.values()) if (q.B === A) for (const u of q.cars) if ((q.L - u.s + A.L) / Math.max(u.v, 1) < gap) return true; } return false;
  }
  /** still side by side with somebody who will be in front after D metres: fall back in good time instead of stopping dead */
  fall(c, e, uv, D) { if (e < 0.5 && D > c.v * c.v / 9) this.zf = Math.min(this.zf, D + 0.4); const T = Math.max(0.6, D / Math.max(c.v, 2)), m = 2.5 + c.v * 0.5 - e - (uv - c.v) * T; if (m > 0) this.zs = Math.min(this.zs, Math.max(-4, -2 * m / (T * T))); }
  /** nearest vehicle ahead on lane B or joining it, for a front that is at f metres on B (may be negative: still on the way there) */
  ahead(c, B, f, own) { const C = B.cars, h = f - c.len / 2; let g = 1e9, lead = null, side = 1e9; if (own?.zips?.length) for (const z of own.zips) side = Math.min(side, z.s - f + own.sb - own.L); if (side > 1e8) side = 0;
    for (let k = C.length - 1; k >= 0; k--) { const u = C[k]; if (u === c || u.s <= h) continue; if (side > 0.5 && u.s - u.len / 2 < own.sb) { this.fall(c, u.s - u.len / 2 - f, u.v, side); if (u.s < own.sb) continue; } g = u.s - u.len / 2 - f; lead = u; break; } if (h < B.sbm) for (const q of B.into) if (q !== own && !own?.zips?.some(z => z.c === q)) for (const u of q.cars) { const p = q.sb - q.L + u.s; if (u === c || p <= h || (p === h && u.id > c.id)) continue; const e = p - u.len / 2 - f; if (e < g) { g = e; lead = u; } }
    if (own?.zips?.length) { const F = f - own.sb + own.L; for (const z of own.zips) { const q = z.c, D = z.s - F; for (let k = 0; k < 2; k++) for (const u of k ? q.A.cars : q.cars) { if (u === c || (k && u.next !== q)) continue; const p = q.sb - q.L + (k ? u.s - q.A.L + q.sa : u.s); if (p <= h || (p === h && u.id > c.id)) continue; const e = p - u.len / 2 - f;
      if (D < 0.5) { if (e < g) { g = e; lead = u; } } else this.fall(c, e, u.v, D); } } }
    if (B.tw && h < B.tw.e) for (const u of B.tw.l.cars) { if (u === c || u.s <= h || u.s > B.tw.e + 4 || (u.s === h && u.id > c.id)) continue; const e = u.s - u.len / 2 - f; if (e < g) { g = e; lead = u; } } this.ag = g; return lead; }
  lead(A, c) { for (const f of A.cars) if (f !== c && f.s < A.L) return f; return null; }

  // ---- obstacles: people on the road, the player, streetcars. Filled by index.js each frame: {x,z,r,vx,vz}; who: 1 = the player, or the Vehicle itself
  addObstacle(x, z, r, vx = 0, vz = 0, who = 0) { const o = this.obst[this.nObst] || (this.obst[this.nObst] = { x: 0, z: 0, r: 0, vx: 0, vz: 0, who: 0 }); this.nObst++; o.x = x; o.z = z; o.r = r; o.vx = vx; o.vz = vz; o.who = who; }
  obstacles() {
    for (const c of this.cars) if (Math.abs(c.glat) > 1.1) this.addObstacle(c.x, c.z, 1.1, c.dx * c.v, c.dz * c.v, c);      // on the wrong side of the line: oncoming drivers wait
    if (!this.nObst && !this.holds.length) return; const G = this.cell; for (const l of G.values()) l.length = 0; for (const c of this.cars) { const k = (Math.floor(c.x / 32) + 2048) * 4096 + Math.floor(c.z / 32) + 2048; let l = G.get(k); if (!l) G.set(k, l = []); l.push(c); }
    for (let n = 0; n < this.nObst; n++) { const o = this.obst[n], i = Math.floor(o.x / 32) + 2048, j = Math.floor(o.z / 32) + 2048; for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) { const l = G.get(a * 4096 + b); if (l) for (const c of l) { if (o.who === c || (o.who === 2 && c.clear > this.t)) continue; const dx = o.x - c.x, dz = o.z - c.z, f = dx * c.dx + dz * c.dz; if (f < 0 || f > 34) continue; c.sample(f, o2); const rl = (o.x - o2[0]) * -o2[4] + (o.z - o2[1]) * o2[3], lt = Math.abs(rl - c.gl - c.latAt(f - o.r - c.len / 2)), vl = Math.abs(o.vx * -o2[4] + o.vz * o2[3]); if (lt > c.wid / 2 + o.r + 0.25 + Math.min(1.2, vl * 0.8)) continue; const g = f - c.len / 2 - o.r; if (g < c.og) { c.og = Math.max(0.1, g); c.ov = Math.max(0, o.vx * o2[3] + o.vz * o2[4]); c.oo = o; c.orl = rl; } } } }
    // behind the open doors of a streetcar whose passengers cross the lane: {x, z (rear door), dx, dz, side (width of the lanes between the car and the sidewalk)}
    for (const h of this.holds) { const i = Math.floor(h.x / 32) + 2048, j = Math.floor(h.z / 32) + 2048; for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) { const l = G.get(a * 4096 + b); if (l) for (const c of l) { if (c.dx * h.dx + c.dz * h.dz < 0.85) continue; const x = c.x - h.x, z = c.z - h.z, q = -(x * h.dx + z * h.dz) - c.len / 2, rt = z * h.dx - x * h.dz; if (rt < 1 || rt > h.side + 1 || q < 0 || q > 45 || q < c.v * c.v / 8) continue; c.oh = Math.min(c.oh, q - 1.5); } } }
  }
  /** wait > 0: stand still for that long with the hazards on (somebody ran into it) */
  /** a streetcar waits for this car: it drives on and ignores streetcars for a moment, so that the track gets free */
  makeWay(c) { if (c.alive) { c.clear = this.t + 4; if (c.curb) c.curb.go = true; } }
  bump(c, sec = 5) { if (!c.alive) return; c.shock = Math.max(c.shock, sec); c.v *= 0.25; c.a = 0; }
  /** drive round something that stands in the way: rl = its offset from the path (+ = right), w = half its width, D = metres to its far end. false when there is no room yet */
  round(c, l, rl, w, D, o) {
    const e = l.edge, sa = c.next ? c.next.sa : 0; if (l.conn || c.old || c.lat || l.L - c.s - sa < D + c.len + 9 || (l.stop && l.stop.s - c.s < D + c.len + 6)) return false; const m = w + c.wid / 2 + 0.6, left = rl - m, right = rl + m, L = l.i > 0 || e.lanes[1 - l.dir]?.length || (l.dir ? e.lf : e.lb) ? -3.7 : -0.5, R = l.i < l.n - 1 ? 3.7 : 0.45;
    for (const k of [left, right]) { if (k < L || k > R) continue; let ok = true; const chk = (x, z, vx, vz, r) => { const ax = x - c.x, az = z - c.z, f = ax * c.dx + az * c.dz, q = az * c.dx - ax * c.dz, vf = vx * c.dx + vz * c.dz; if (Math.abs(q - k) > r + c.wid / 2 + 0.35 && Math.abs(q - k / 2) > r + c.wid / 2) return; const T = 1.5 + (D + 8) / 3.2; if (f + (vf < 0 ? vf * T : 0) < D + c.len + 5 && f > -c.len / 2 - 3 - Math.max(0, vf) * 1.9) ok = false; };
      for (const u of this.cars) if (u !== c && u !== o.car && Math.abs(u.x - c.x) + Math.abs(u.z - c.z) < 130 && Math.abs(u.y - c.y) < 3) for (const j of u.len > 6.5 ? [-0.3, 0.3] : [0]) chk(u.x + u.dx * u.len * j, u.z + u.dz * u.len * j, u.dx * u.v, u.dz * u.v, 1.2); if (ok) for (let n = 0; n < this.nObst; n++) { const b = this.obst[n]; if (b.who !== c && Math.hypot(b.x - o.x, b.z - o.z) > 0.1 + (b.who === 1 && o.who === 1 ? 3 : 0)) chk(b.x, b.z, b.vx, b.vz, b.r * 0.8); }
      if (ok) { c.gob = o; c.gl = k; c.ind = k < 0 ? -1 : 1; c.indT = 2.2; c.wait = 0; return true; } } return false;
  }
  honk(c, p) { if (this.t < c.hk) return; c.hk = this.t + 5 + this.r() * 8; if (this.r() < p) this.onHonk?.(c); }

  step(dt) {
    this.t += dt; this.tick = (this.tick | 0) + 1; const net = this.net; for (const c of this.cars) { c.og = c.oh = 1e9; c.ov = 0; c.oo = null; c.keep(); } this.obstacles();
    for (const l of this.active) { if (!l.cars.length) { this.active.delete(l); continue; } const C = l.cars; for (let k = 0; k < C.length; k++) this.think(C[k], l, k ? C[k - 1] : null, dt); }
    for (let i = this.cars.length - 1; i >= 0; i--) { const c = this.cars[i]; c.move(dt); if (c.gone) this.remove(c); } void net;
  }
  think(c, l, f, dt) {
    if (f && f === c.gob?.car) f = l.cars[l.cars.indexOf(f) - 1] || null;
    if (f && c.v === 0 && f.v === 0 && !f.curb && c.wait > 1.5 && c.og > 1e8 && !c.shock && f.s - f.len / 2 - c.s - c.len / 2 < 4 && (this.tick + c.id) & 3) { c.wait += dt; c.stuck += dt; if (l.stop && c.pass !== l) c.stuck = Math.min(c.stuck, 12); return; }      // standing in a queue
    const net = this.net, v = c.v; let v0 = l.spd * c.k0, gap = 1e9, dv = 0, fix = 1e9; this.zs = 9; this.zf = 1e9; if (!l.conn && l.edge.cls === 0) v0 = Math.min(v0, l.spd * c.k0 * (0.94 + 0.1 * (l.n - 1 - l.i)));
    const front = c.s + c.len / 2, stopAt = (d) => { if (d < fix) fix = Math.max(0.05, d); };      // a fixed point: no time headway, a steady 2 m/s2
    if (f) { gap = f.s - f.len / 2 - front; dv = v - f.v; } const oo = c.og < gap ? c.oo : null; if (oo) { gap = c.ov < 0.4 && !c.gob ? Math.max(0.1, c.og - 2.6) : c.og; dv = v - c.ov; }      // room to steer round what does not move
    if (c.oh < 1e8) stopAt(c.oh); if (c.shock > 0) { c.shock = Math.max(0, c.shock - dt); stopAt(0.05); }
    // something stands in the way: wait, honk at the player, go round it when there is room
    if (c.gob) { const q = c.gob, d = (q.x - c.x) * c.dx + (q.z - c.z) * c.dz; v0 = Math.min(v0, 4.4); if (d < -c.len / 2 - q.r - 1.7 || q.car && (!q.car.alive || q.car.lane !== l && !l.conn || q.car.v > 2)) { c.gob = null; c.gl = 0; if (d < 0) { c.ind = c.glat < 0 ? 1 : -1; c.indT = 1.4; } } } else if (Math.abs(c.glat - c.gl) > 0.3) v0 = Math.min(v0, 5.5);
    else if (v < 0.3 && c.wait > c.calm && (this.tick + c.id) % 8 === 0) { const st = l.stop, held = st && st.s - c.s < 60 && c.pass !== l && net.light(st.sig, st.ph) !== 'g'; if (oo && c.ov < 0.4) { if (oo.who === 1 && !held) this.honk(c, 0.75); if (!held && c.og < 9) this.round(c, l, c.orl, oo.r, c.og + c.len / 2 + 2 * oo.r, { x: oo.x, z: oo.z, r: oo.r, who: oo.who }); } else if (f?.curb && f.v < 0.1 && gap < 10) this.round(c, l, f.glat, f.wid / 2, gap + c.len / 2 + f.len, { x: f.x, z: f.z, r: f.len / 2, car: f }); }
    if (oo?.who === 1 && c.a < -4.2 && v > 2) this.honk(c, 1);
    // fares and deliveries at the curb, hazards on
    if (c.curb) { const q = c.curb; if (q.t > 0) { stopAt(q.s - c.s); if (v < 0.1 && q.s - c.s < 3) q.t -= dt; c.wait = Math.min(c.wait, 1); c.stuck = 0; } else { c.gl = 0; if (!q.go) { q.go = this.t + 1.6; c.ind = -1; c.indT = 3.5; } if (this.t < q.go) stopAt(0.05); else c.curb = null; } }
    else if (CURB[c.type] && !l.conn && l.n > 1 && l.i === l.n - 1 && v > 4 && !c.lat && !c.gob && !c.old && l.edge.cls > 1 && l.edge.cls < 6 && !(l.edge.fl & 3) && this.r() < CURB[c.type] * dt && l.L - c.s - (c.next ? c.next.sa : 0) > 60 && c.s > 14 && !l.cars.some(u => u.curb)) { c.curb = { s: c.s + 26 + this.r() * 8, t: 9 + this.r() * 20, go: 0 }; c.gl = Math.max(0, 1.45 - c.wid / 2) * 0.9; c.ind = 1; c.indT = 3; }
    // look along the planned path
    for (const b of l.bends || NONE) if (b[2] > c.s - 2) { const k = Math.max(0, b[0] - front + 1), m = Math.sqrt(b[1] * b[1] + 3.2 * k); if (m < v0) v0 = m; }
    if (l.conn && front < 7) { const C = l.A.cars, u = C[C.length - 1], e = l.A.L - l.sa; if (u && u.s > e) { const g = u.s - u.len / 2 - e - front; if (g < gap && g > -2) { gap = Math.max(0.1, g); dv = v - u.v; } } }
    if (l.gh.length) for (const u of l.gh) { const p = u.s * l.L / u.lane.L; if (u === c || u.lane.edge !== l.edge || p <= c.s) continue; const g = p - u.len / 2 - front; if (g < gap) { gap = Math.max(0.1, g); dv = v - u.v; } }      // still leaving this lane
    if (c.old) { const C = c.old.cars, k0 = c.old.L / l.L; for (let k = C.length - 1; k >= 0; k--) { const u = C[k]; if (u.s <= c.s * k0) continue; const g = u.s - u.len / 2 - front * k0; if (g < gap) { gap = Math.max(0.1, g); dv = v - u.v; } break; } }
    if (!l.conn && c.next) { const q = c.next, e = l.L - q.sa - front; if (e < 40 + v * 3) { net.conflicts(q); if (q.zips.length) { const u = this.ahead(c, q.B, q.sb - q.L - e, q); if (u && this.ag < gap) { gap = Math.max(0.1, this.ag); dv = v - u.v; } } } }
    if (!l.conn && c.s < l.sbm) { const u = this.ahead(c, l, front, null); if (u && this.ag < gap) { gap = Math.max(0.1, this.ag); dv = v - u.v; } }
    let d = (l.conn ? l.L : l.L - (c.next ? c.next.sa : 0)) - front, cur = l, nx = c.next, look = Math.max(30, v * v / 3.6 + 12), hop = 0, hold = false; if (!l.conn && l.stop && c.pass !== l) { const st = l.stop, q = st.s - front; if (q < -0.8) c.pass = l; else if (q < look) { const g = net.light(st.sig, st.ph); if (g === 'r' || (g === 'y' && q > v * v / 6.4)) { if (nx?.turn === 1 && c.wait > 1.4 && q < 3 && g === 'r') c.rtor = true; if (!(c.rtor && nx?.turn === 1)) { stopAt(q + 0.3); hold = true; if (c.grant) c.release(); } } else c.rtor = false; } }
    if (!f || l.conn || (f.grant && f.grant === f.next)) while (d < look && hop < 5) {
      if (!cur.conn) { if (!nx) { stopAt(d - 0.5); break; }      // dead end: wait there until nobody looks
       
        if (c.grant !== nx || cur !== l) { if (hold && cur === l) break; if (cur === l && d < Math.max(7, v * v / 4.4 + 5)) { const must = l.ctl === 1 || l.ctl === 3 || (l.ctl === 2 && false) || c.rtor; if (d < 3.2 && v < 0.6 && !c.arrive) c.arrive = this.t; if ((!must || (c.arrive && this.t - c.arrive > c.pause) ) && (c.g2 = null, this.gate(c, l, nx))) { c.grant = nx; nx.users.add(c); if (c.g2 && c.g2 !== nx) { c.grant2 = c.g2; c.g2.users.add(c); } } else stopAt(d - 0.2); } else if (cur === l) stopAt(d + 0.5 + (l.ctl === 0 || l.ctl === 4 ? 14 : 0)); else if (!cur.stop) { const must = cur.ctl === 1 || cur.ctl === 3, near = d < Math.max(3.2, v * v / 4.4 + 5); if (cur !== c.after || nx !== c.next2) { if (must) stopAt(d); } else if (c.grant2 !== nx) { if (d < 3.2 && v < 0.6 && !c.arrive) c.arrive = this.t; if (near && (!must || (c.arrive && this.t - c.arrive > c.pause)) && (c.g2 = null, this.gate(c, cur, nx))) { if (c.grant2) c.grant2.users.delete(c); c.grant2 = nx; nx.users.add(c); } else if (near || must) stopAt(d - 0.2); } }      // a short piece of road: see to its far end before getting there
          else { const q = d - (cur.L - nx.sa - cur.stop.s), g = net.light(cur.stop.sig, cur.stop.ph); if (g !== 'g') stopAt(q + 0.3); } if (Math.min(gap, fix) <= d) break; }
        const vc = nx.spd * (nx.turn ? 1 : c.k0), lim = Math.sqrt(vc * vc + 3.4 * Math.max(0, d)); if (lim < v0) v0 = lim; const C = nx.cars, u = C[C.length - 1]; if (u && u !== c) { const g = d + u.s - u.len / 2; if (g < gap) { gap = g; dv = v - u.v; } break; }
        if (!nx.sib) net.conflicts(nx); for (const { c: q, e } of nx.sib) { const S = q.cars, w = S[S.length - 1]; if (w && w !== c && w.s - w.len / 2 < e + nx.sa - q.sa + 1) { const g = d + nx.sa - q.sa + w.s - w.len / 2; if (g < gap) { gap = g; dv = v - w.v; } } }
        d += nx.L; cur = nx; nx = null;
      } else { const B = cur.B, sb = cur.sb; if (B.stop && B.stop.s > sb - 1) { const q = d + B.stop.s - sb, g = net.light(B.stop.sig, B.stop.ph); if (q > 0 && q < look && (g === 'r' || (g === 'y' && q > v * v / 6.4))) stopAt(q + 0.3); } const u = this.ahead(c, B, sb - d, cur); if (u) { const g = this.ag; if (g < gap) { gap = Math.max(0.1, g); dv = v - u.v; } if ((g > 0 || u.lane === B) && !(B.stop && u.lane === B && u.s - u.len / 2 > B.stop.s)) break; } for (const b of B.bends) { const m = Math.sqrt(b[1] * b[1] + 3.2 * Math.max(0, d + b[0] - sb)); if (b[2] > sb && m < v0) v0 = m; } if (B.spd * c.k0 < v0) v0 = Math.max(B.spd * c.k0, Math.min(v0, Math.sqrt(B.spd * B.spd + 3 * Math.max(0, d)))); nx = B === c.after ? c.next2 : null; d += B.L - sb - (nx ? nx.sa : 0); cur = B; if (cur !== c.after) break; }
      hop++;
    }
    fix = Math.min(fix, this.zf);
    // following: never harder than it takes to stop behind a leader who brakes; fixed points: a steady stop
    const s0 = c.s0, sS = s0 + Math.max(0, v * c.T + v * dv / (2 * Math.sqrt(c.am * 2.2))), r = v / Math.max(1, v0), fr = v > v0 ? -clamp((v - v0) * 0.9, 0, 3) : c.am * (1 - r * r * r * r); let a = fr; if (gap < 1e8) { const vl = Math.max(0, v - dv), need = v * v / (2 * Math.max(0.3, gap - 1 + vl * vl / 8)); a = Math.min(fr, Math.max(-need - 1, c.am * (1 - (sS / Math.max(0.3, gap)) ** 2))); } if (fix < 1e8) a = Math.min(a, c.am * (1 - r * r * r * r - ((1 + v * 0.25 + v * v / (2 * Math.sqrt(c.am * 2.4))) / Math.max(0.3, fix)) ** 2)); a = Math.min(a, this.zs); a = clamp(a, -Math.min(8, 3 + v), c.am); gap = Math.min(gap, fix); if (v < 0.05) { if (a > 0.1) { if ((c.react += dt) < c.rt) a = 0; } else c.react = 0; }      // nobody starts in the instant the car in front does
    c.a += (a - c.a) * Math.min(1, dt * (a < c.a ? 9 : 3.5)); if (v < 0.15 && a <= 0.02) { c.a = Math.min(0, c.a); } c.gap = gap; if (v < 0.4) { c.wait += dt; c.stuck += dt; } else { c.wait = v > 1.5 ? 0 : c.wait; c.stuck = v > 2 ? 0 : c.stuck; }
    if (l.stop && c.pass !== l && c.stuck > 0) c.stuck = Math.min(c.stuck, 12);
    if (c.wait > 20 && !l.conn && !c.grant && (this.tick + c.id) % 300 === 0 && !hold) c.plan();      // blocked for long: try another way
    // lane change
    if (!l.conn && l.n > 1 && (c.lc -= dt) < 0) { c.lc = 1 + this.r() * 1.5; if (c.lat === 0 && c.s > 12 && l.L - c.s - (c.next ? c.next.sa : 0) > 22 + Math.max(26, v * 3.4) && v > 3.5 && !c.old && !c.gob && !c.glat && !c.curb && (c.lcd || gap < v * 2.4 + 8 && dv > -0.5 || this.r() < 0.02)) { const base = c.am * (1 - r ** 4 - (sS / Math.max(1, gap)) ** 2); let best = null, bg = base + (c.lcd ? 0.05 : 0.35); for (const j of [l.i - 1, l.i + 1]) { if (j < 0 || j >= l.n) continue; const m = l.edge.lanes[l.dir][j], s = c.s * m.L / l.L, C = m.cars; let k = 0; while (k < C.length && C[k].s > s) k++; const F = C[k - 1], B = C[k], gf = F ? F.s - F.len / 2 - s - c.len / 2 : 200, gb = B ? s - c.len / 2 - B.s - B.len / 2 : 200; if (gf < 5 + v * 0.7 || (F && F.v < 2.5 && gf < 34) || gb < 5 + Math.max(0, B ? (B.v - v) * 2.5 : 0) + (B ? B.v * 0.6 : 0)) continue; const q = s0 + v * c.T + (F ? v * (v - F.v) / 4 : 0), acc = c.am * (1 - r ** 4 - (Math.max(s0, q) / gf) ** 2); if (acc > bg) { bg = acc; best = [m, s, k]; } } const side = best ? (best[0].i > l.i ? 1 : -1) : 0; if (side !== c.lcd) { c.lcd = side; if (side) { c.ind = side; c.indT = 3; c.lc = 0.9 + this.r() * 0.7; } else c.indT = Math.min(c.indT, 0.2); } else if (best) { c.lcd = 0; let [m, s, k] = best; l.cars.splice(l.cars.indexOf(c), 1); m.cars.splice(k, 0, c); this.active.add(m); l.h = 0; l.at(c.s, o1); for (let i = 0; i < 3; i++) { m.h = 0; m.at(s, o2); s = clamp(s + (o1[0] - o2[0]) * o2[3] + (o1[1] - o2[1]) * o2[4], 0, m.L); } m.h = 0; m.at(s, o2); c.lat = c.lat0 = (o1[0] - o2[0]) * -o2[4] + (o1[1] - o2[1]) * o2[3]; c.latS = 0; c.latD = Math.max(26, v * 3.4); c.ind = m.i > l.i ? 1 : -1; c.indT = 2.6; c.release(); c.old = l; l.gh.push(c); c.lane = m; c.s = s; c.plan(); } } else c.lcd = 0; }
  }
}

export class Vehicle {
  constructor() { this.ref = 0; this.id = 0; this.position = { x: 0, y: 0, z: 0 }; this.dims = null; this.w = { x: 0, y: 0, z: 0, dx: 0, dz: 0, yaw: 0, pitch: 0, roll: 0, steer: 0, spin: 0, seed: 0, dims: null }; this.px = this.py = this.pz = this.pw = this.pp = this.pr = this.ps = 0; }
  /** remember the pose before a step, so that frames between two steps can be drawn smoothly */
  keep() { this.px = this.x; this.py = this.y; this.pz = this.z; this.pw = this.yaw; this.pp = this.pitch + this.grade; this.pr = this.roll; this.ps = this.steer; }
  /** the pose at part k (0..1) of the way through the last step of h seconds */
  view(k, h) { const w = this.w; w.x = this.px + (this.x - this.px) * k; w.y = this.py + (this.y - this.py) * k; w.z = this.pz + (this.z - this.pz) * k; let a = this.yaw - this.pw; if (a > Math.PI) a -= 6.283185307; else if (a < -Math.PI) a += 6.283185307; w.yaw = this.pw + a * k; w.dx = this.dx; w.dz = this.dz; w.pitch = this.pp + (this.pitch + this.grade - this.pp) * k; w.roll = this.pr + (this.roll - this.pr) * k; w.steer = this.ps + (this.steer - this.ps) * k; w.spin = this.spin - this.v * h * (1 - k) / this.dims.wheelRadius; w.seed = this.seed; w.dims = this.dims; return w; }
  init(sim, lane, s, type, len, wid, color, v) {
    this.sim = sim; this.id = sim.id++; this.lane = lane; this.s = s; this.type = type; this.dims = TYPES[type]; this.len = len; this.wid = wid; this.color = color; this.v = v; this.a = 0; const r = sim.r, big = len > 7; this.k0 = big ? 0.86 + 0.1 * r() : 0.92 + 0.26 * r(); this.T = 1.05 + 0.7 * r(); this.s0 = 1.7 + 1.1 * r(); this.am = big ? 1.1 : 1.5 + 0.9 * r(); this.pause = 0.7 + r();
    this.glat = this.gl = this.gls = 0; this.gob = this.curb = this.oo = null; this.oh = 1e9; this.orl = 0; this.shock = this.react = this.lcd = this.hk = 0; this.rt = 0.25 + 0.75 * r(); this.calm = 2.4 + 3 * r();
    this.old = null; this.lat = this.lat0 = this.latS = 0; this.latD = 1; this.fx = this.fz = this.bx = this.bz = this.rb = this.tilt = this.lean = 0; this.next = this.next2 = this.after = null; this.grant = this.grant2 = this.g2 = null; this.held = []; this.pass = null; this.rtor = false; this.wait = 0; this.stuck = 0; this.arrive = 0; this.lc = r() * 3; this.ind = 0; this.indT = 0; this.gone = false; this.alive = true; this.spin = r() * 6; this.steer = 0; this.pitch = this.roll = this.pv = this.rv = 0; this.yaw = 0; this.y = NaN; this.og = 1e9; this.ov = 0; this.seed = r(); this.driver = 1; this.drivable = !TYPES[type].service; this.brake = 0; this.gap = 1e9; this.dirt = r() * r(); this.dx = 0; this.dz = -1; this.plan();
  }
  get speed() { return this.v; }
  pick(l) { const N = this.sim.net.next(l); if (!N.length) return null; const wb = this.dims.wheelbase, k = wb > 3.9 ? wb * 1.5 : 0, W = (q) => q.w * (q.lane.R < k ? 0.05 : 1) * (q.to.cars.length && !this.sim.net.next(q.to).length ? 1e-4 : 1);      // not into a dead end where somebody waits already
    let w = 0; for (const q of N) w += W(q); let r = this.sim.r() * w; for (const q of N) if ((r -= W(q)) <= 0) return q; return N[N.length - 1]; }
  plan() { const q = this.pick(this.lane); this.next = q ? q.lane : null; this.after = q ? q.to : null; const n = this.after && this.pick(this.after); this.next2 = n ? n.lane : null; this.after2 = n ? n.to : null; this.arrive = 0; this.rtor = false; }
  unghost() { if (this.old) { const G = this.old.gh, i = G.indexOf(this); if (i >= 0) G.splice(i, 1); this.old = null; } }
  release() { if (this.grant) { this.grant.users.delete(this); this.grant = null; } if (this.grant2) { this.grant2.users.delete(this); this.grant2 = null; } for (const c of this.held) c.users.delete(this); this.held.length = 0; }
  /** path point f metres ahead of the vehicle centre (behind: along the same lane) */
  sample(f, o) { let l = this.lane, s = this.s + f; for (let k = 0; k < 3; k++) { if (l.conn) { if (s <= l.L) break; s += l.sb - l.L; l = l.B; } else { const q = k ? (l === this.after ? this.next2 : null) : this.next; if (!q || s <= l.L - q.sa) break; s -= l.L - q.sa; l = q; } } this.sl = l; return l.at(s, o); }
  move(dt) {
    this.v = Math.max(0, this.v + this.a * dt); if (this.v < 0.05 && this.a < 0.05) this.v = 0; const ds = this.v * dt; this.s += ds; this.spin = (this.spin + ds / this.dims.wheelRadius) % 6.283185; let l = this.lane, n = 0;
    for (; n < 4; n++) { const E = l.conn ? l.L : l.L - (this.next ? this.next.sa : 0); if (this.s <= E) break; const q = l.conn ? l.B : this.next; if (!q || q.dead || (q.edge && q.edge.dead)) { this.gone = true; return; } const C = l.cars, i = C.indexOf(this); if (i >= 0) C.splice(i, 1); this.s -= E; if (l.conn) this.s += l.sb; this.lane = q; this.unghost(); { const Q = q.cars; let k = Q.length; while (k > 0 && Q[k - 1].s < this.s) k--; Q.splice(k, 0, this); } this.sim.active.add(q);
      if (q.conn) { if (this.grant !== q) { q.users.add(this); if (this.grant) this.grant.users.delete(this); } this.held.push(q); this.grant = null; this.arrive = 0; this.rtor = false; } else { this.next = this.next2; this.after = this.after2; if (!this.next || this.next.A !== q || this.next.dead) { const p = this.pick(q); this.next = p ? p.lane : null; this.after = p ? p.to : null; } const p = this.after && this.pick(this.after); this.next2 = p ? p.lane : null; this.after2 = p ? p.to : null; if (this.grant2) { if (this.next === this.grant2) this.grant = this.grant2; else this.grant2.users.delete(this); this.grant2 = null; } } l = q; }
    if (this.held.length && !l.conn && this.s > this.held[this.held.length - 1].sb + this.len / 2 + 0.6) { for (const c of this.held) c.users.delete(this); this.held.length = 0; }
    if (this.lat) { const t = Math.min(1, (this.latS += ds) / this.latD); this.lat = t < 1 ? this.lat0 * (1 - t * t * t * (t * (t * 6 - 15) + 10)) : 0; if (this.old && Math.abs(this.lat) < Math.max(0.15, Math.abs(this.lat0) - 2.4)) this.unghost(); } if (this.indT > 0) this.indT -= dt;
    if (this.glat !== this.gl || this.gls) { const D = this.gl - this.glat, v = Math.max(1, this.v), m = Math.min(0.6, 2.6 / v), k = ds * Math.min(0.26, 2 / (v * v)); this.gls += clamp(clamp(D * 0.42, -m, m) - this.gls, -k, k); this.glat += this.gls * ds; if (Math.abs(D) < 0.03 && Math.abs(this.gls) < 0.03) { this.glat = this.gl; this.gls = 0; } }
    const g = this.gob?.car; if (g && g.lane === this.lane && this.s > g.s) { const C = this.lane.cars, i = C.indexOf(this), j = C.indexOf(g); if (i > j && j >= 0) { C.splice(i, 1); C.splice(j, 0, this); } } this.pose(dt, false);
  }
  /** how far beside the middle of its lane a car that is changing lanes will be, f metres further on */
  latAt(f) { if (!this.lat) return 0; const t = Math.min(1, (this.latS + Math.max(0, f)) / this.latD); return this.lat0 * (1 - t * t * t * (t * (t * 6 - 15) + 10)); }
  /** light bits for the renderer */
  signals() { if (this.shock > 0 || this.curb && this.curb.t > 0 && this.v < 3) return 2; if (this.indT > 0) return this.ind; const l = this.lane, q = l.conn ? l : this.next; if (!q || !q.turn) return 0; return l.conn || l.L - this.s < 38 ? q.turn : 0; }
  /** The front axle follows the path, the rear axle is towed behind it: long vehicles cut corners as real ones do. All four wheels stand on the drawn surface. */
  pose(dt, snap) {
    if (!snap && this.v === 0 && Math.abs(this.pv) + Math.abs(this.rv) < 1e-4 && (this.sim.tick + this.id) % 30) { this.brake = 0.25; return; }
    const D = this.dims, wb = D.wheelbase, S = this.sim.surface, h2 = wb / 2; this.sample(h2, o1); const lat = this.lat + this.glat, fx = o1[0] - o1[4] * lat, fz = o1[1] + o1[3] * lat, ref = o1[2], br = this.sl.edge.fl & 1 || (this.sl.conn && this.sl.B.edge.fl & 1); let bx, bz;
    if (snap) { this.lane.at(this.s - h2, o2); bx = o2[0] - o2[4] * lat; bz = o2[1] + o2[3] * lat; this.rb = o2[2]; } else { bx = this.bx; bz = this.bz; } let dx = fx - bx, dz = fz - bz; const L = Math.hypot(dx, dz) || 1; dx /= L; dz /= L; bx = fx - dx * wb; bz = fz - dz * wb;
    const mx = fx - this.fx, mz = fz - this.fz, mm = Math.hypot(mx, mz); if (snap) { this.steer = Math.atan2(dx * o1[4] - dz * o1[3], dx * o1[3] + dz * o1[4]); } else { if (mm > 0.01) { const st = clamp(Math.atan2(dx * mz - dz * mx, dx * mx + dz * mz), -0.7, 0.7); this.steer += (st - this.steer) * Math.min(1, dt * 10); } this.rb += (ref - this.rb) * Math.min(1, mm / wb); }
    const yaw = Math.atan2(dx, -dz); let w = yaw - this.yaw; w = snap ? 0 : Math.atan2(Math.sin(w), Math.cos(w)); const side = clamp(w / Math.max(dt, 1e-3), -1.5, 1.5) * this.v; this.fx = fx; this.fz = fz; this.bx = bx; this.bz = bz; this.yaw = yaw; this.dx = dx; this.dz = dz; this.x = (fx + bx) / 2; this.z = (fz + bz) / 2;
    const ex = this.x - this.sim.cx, ez = this.z - this.sim.cz, r2 = ex * ex + ez * ez, every = r2 < 4900 ? 1 : r2 < 25600 ? 2 : 5, far = !snap && every > 1, n = this.sim.tick + this.id;      // beyond 70 m: every second step, beyond 160 m every fifth, carried along the slope between
    if (snap || (far ? n % every === 0 : mm > 1e-4 || n % 30 === 0)) {
      const t = D.track / 2, px = -dz * t, pz = dx * t; let y, gp, rl; if (S) { const a = S(fx + px, fz + pz, ref, br), b = S(fx - px, fz - pz, ref, br), c = S(bx + px, bz + pz, this.rb, br), d = S(bx - px, bz - pz, this.rb, br); y = (a + b + c + d) / 4; gp = Math.atan2(a + b - c - d, 2 * wb); rl = Math.atan2(a + c - b - d, 4 * t); } else { y = (ref + this.rb) / 2; gp = Math.atan2(ref - this.rb, wb); rl = 0; }
      this.ty = y; this.tg = clamp(gp, -0.3, 0.3); this.tl = clamp(rl, -0.12, 0.12); } else if (far) this.ty += Math.tan(this.tg) * this.v * dt;
    if (snap || !(this.y === this.y)) { this.y = this.ty; this.grade = this.tg; this.tilt = this.tl; } else { const k = 1 - Math.exp(-dt * 22); this.y += Math.tan(this.grade) * this.v * dt; this.y += (this.ty - this.y) * k; this.grade += (this.tg - this.grade) * k; this.tilt += (this.tl - this.tilt) * k; } const p = this.position; p.x = this.x; p.y = this.y; p.z = this.z; if (snap) this.keep();
    if (!snap) { const soft = this.len > 7 ? 0.6 : 1, tp = clamp(this.a * 0.004 * soft, -0.012, 0.008), tr = clamp(side * 0.004 * soft, -0.014, 0.014); this.pv += ((tp - this.pitch) * 60 - this.pv * 9) * dt; this.pitch += this.pv * dt; this.rv += ((tr - this.lean) * 60 - this.rv * 9) * dt; this.lean += this.rv * dt; this.roll = this.lean + this.tilt; const b = this.a < -0.5 || (this.v < 0.3 && this.a <= 0.05); this.brake = b ? 0.25 : this.brake - dt; }
  }
}
void RANK; void MIX;
