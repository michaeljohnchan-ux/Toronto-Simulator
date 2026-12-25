// Pedestrian behaviour: spawn by place and hour, walk the graph, wait for signals, keep clear of each other and of the player.
import { along } from './graph.js';
const bump = (h, c, w) => { let d = Math.abs(h - c); d = Math.min(d, 24 - d); return Math.exp(-(d * d) / (w * w)); }, PI2 = Math.PI * 2;
const o = [0, 0, 0, 0, 0], q = [0, 0, 0, 0, 0];
export class Sim {
  constructor(ctx, G, rnd, api) { Object.assign(this, { ctx, G, r: rnd, api }); this.list = []; this.free = []; this.act = []; this.cum = []; this.total = 0; this.at = [1e9, 0]; this.ver = -1; this.tAct = 0; this.grid = new Map(); this.sigs = null; this.clock = 0; this.warm = 0; ctx.loadJSON('data/furniture/signals.json').then(d => { this.sigs = d?.signals || []; }); }
  /** people per 100 m of edge at this hour */
  weights() {
    const e = this.ctx.env, h = e.time, wd = e.date.getDay() % 6 !== 0, wet = 1 - .45 * Math.min(1, e.rain || 0), cold = e.season === 'winter' ? .75 : 1, day = Math.max(0, Math.min(1, (h - 6.5) / 3)) * Math.max(0, Math.min(1, (23.3 - h) / 3));
    return [day * (.55 + .45 * bump(h, 15, 4.5)) * wet * cold, (wd ? .08 + bump(h, 8.7, 1.1) + 1.0 * bump(h, 12.6, 1) + 1.1 * bump(h, 17.1, 1.1) + .35 * bump(h, 14.5, 3) : .08 * day) * wet, (bump(h, 23, 3.2) + .4 * bump(h, 19, 2)) * wet, (e.season === 'summer' ? 1 : e.season === 'winter' ? .25 : .6) * wet * wet * (bump(h, 17.5, 4) + .6 * bump(h, 8, 2.2)), .06 + .94 * day * cold];
  }
  refresh(cx, cz, R) {
    const w = this.weights(); this.W = w; this.act.length = 0; this.cum.length = 0; let T = 0, want = 0;
    for (const e of this.G.edges) { const d = Math.hypot(e.mx - cx, e.mz - cz) - e.L * .5; if (d > R || e.L < 1) continue; let c = 0; for (let i = 0; i < 5; i++) c += e.d[i] * w[i]; if (e.k === 1) c *= .5; if (e.k === 4) c *= .4; c *= Math.min(1.3, e.w / 3.2); e.crowd = c; const n = c * e.L / 100; want += n; T += n * Math.min(1, 40 / Math.max(d, 1)); this.act.push(e); this.cum.push(T); }
    this.total = T; this.want = want; this.at = [cx, cz]; this.ver = this.G.version; this.tAct = 0;
  }
  sample() { let a = 0, b = this.cum.length - 1; const x = this.r() * this.total; while (a < b) { const m = (a + b) >> 1; if (this.cum[m] < x) a = m + 1; else b = m; } return this.act[a]; }
  walk(e, arm) { const R = this.ctx.services.get('roads'), s = this.sigs?.[e.sig]; if (!s) return 'w'; if (R?.walkState) { const w = R.walkState(s.id, e.arm); if (w) return w.state; } const u = (this.clock + s.offset) % s.cycle, a = s.split * s.cycle, ph = u < a ? 0 : 1, left = ph ? s.cycle - u : a - u; return s.arms[e.arm]?.p === ph ? 'd' : left > 18 ? 'w' : 'd'; }
  pickNext(a) {
    const e = a.e, N = this.G.nodes.get(a.dir > 0 ? e.b : e.a); if (!N) return null; along(e, a.dir, e.L, q); const hx = q[3], hz = q[4]; let best = null, T = 0; if (a.home === undefined) a.home = 0;
    for (const f of N.e) { if (f === e || f.L < .2) continue; const d = this.G.nodes.get(f.a) === N ? 1 : -1; along(f, d, Math.min(1, f.L), q); const n0 = N, c = (q[0] - n0.x) * hx + (q[1] - n0.z) * hz, l = Math.hypot(q[0] - n0.x, q[1] - n0.z) || 1, k = c / l; let w = (f.crowd + .6) * (k < -.5 ? .03 : k < .3 ? .35 : 1.6); if (a.jog) w *= 1 + f.d[3] / 12; if (f.k === 4) w *= .35; T += w; if (this.r() * T < w) best = [f, d]; }
    return best || [e, -a.dir];
  }
  place(a, e, dir, s) { a.e = e; a.dir = dir; a.s = s; a.next = null; along(e, dir, s, o); const h = Math.max(.15, e.w / 2 - .4); a.lf = (this.r() < .78 ? .15 + .8 * this.r() : -.1 - .7 * this.r()); a.x = o[0] - o[4] * a.lf * h; a.z = o[1] + o[3] * a.lf * h; a.h = Math.atan2(o[3], o[4]); a.y = NaN; a.vx = o[3]; a.vz = o[4]; }
  spawn(n, far) {
    const A = this.api, C = this.ctx.camera.position;
    for (let k = 0; k < n; k++) {
      if (this.list.length >= A.cap - 3) return; const e = this.sample(); if (!e || (e.k === 1 && !far)) continue; const s = this.r() * e.L; along(e, 1, s, o); const d = Math.hypot(o[0] - C.x, o[1] - C.z); if (d > A.R || d < 1.5 || (!far && d < 95 && A.visible(o[0], this.ctx.heightAt(o[0], o[1]) + 1, o[1]))) continue;
      const W = this.W, biz = e.d[1] * W[1], all = e.crowd / Math.min(1.3, e.w / 3.2) + .01, rain = (this.ctx.env.rain || 0) > .15, r = this.r(), stand = e.k !== 1 && e.k !== 4 && e.w > 2.6 && e.d[0] + e.d[2] > 14 && r < .2;
      const kind = rain && this.r() < .5 ? 'rain' : !stand && !rain && this.r() < .5 * e.d[3] * W[3] / all ? 'jog' : this.r() < biz / all ? 'biz' : 'casual';
      if (stand) {
        const m = this.r() < .4 ? 1 : this.r() < .7 ? 2 : 3, side = this.r() < .5 ? -1 : 1, hw = e.w / 2 - .25, gx = o[0] - o[4] * side * hw, gz = o[1] + o[3] * side * hw, a0 = this.r() * PI2; if (this.busy(gx, gz, 1.3)) continue;
        for (let i = 0; i < m; i++) { const a = this.make(kind === 'jog' ? 'casual' : kind); if (!a) return; const t = a0 + i / m * PI2 + (this.r() - .5) * .5, rr = m > 1 ? .42 + .08 * m : 0; a.e = e; a.dir = 1; a.s = s; a.x = gx + Math.sin(t) * rr; a.z = gz + Math.cos(t) * rr; a.y = NaN; a.h = m > 1 ? t + Math.PI + (this.r() - .5) * .4 : Math.atan2(o[4] * side, -o[3] * side) + (this.r() - .5); a.st = 'stand'; a.vx = a.vz = a.v = 0; a.life = 40 + this.r() * 120; a.base = a.look.hold ? 'idle' : m > 1 && i % 2 === 0 ? 'talk' : m > 1 && this.r() < .5 ? 'talk2' : this.r() < .5 ? 'idle' : 'idle2'; A.clip(a, a.base, true); }
        continue;
      }
      const a = this.make(kind); if (!a) return; this.place(a, e, this.r() < .5 ? 1 : -1, s); a.st = 'walk'; a.jog = kind === 'jog'; a.want = a.jog ? 2.5 + this.r() * .8 : (a.look.old ? .95 : 1.22) + this.r() * .32; a.v = a.want; A.clip(a, a.jog ? 'run' : a.gait, true); a.life = 1e9;
      if (!a.jog && this.r() < .3) { const b = this.make(this.r() < .12 ? 'kid' : kind); if (b) { b.lead = a; b.side = this.r() < .5 ? 1 : -1; b.e = e; b.dir = a.dir; b.s = a.s; b.x = a.x - o[4] * .6 * b.side; b.z = a.z + o[3] * .6 * b.side; b.h = a.h; b.y = NaN; b.vx = a.vx; b.vz = a.vz; b.st = 'walk'; b.want = b.v = a.want; b.life = 1e9; A.clip(b, b.gait, true); a.want = Math.min(a.want, 1.3); } }
    }
  }
  make(kind) { const a = this.api.make(kind); if (a) this.list.push(a); return a; }
  busy(x, z, r) { const l = this.near(x, z); for (const b of l) if ((b.x - x) ** 2 + (b.z - z) ** 2 < r * r) return true; return false; }
  near(x, z) { const L = this._n || (this._n = []); L.length = 0; const a = Math.floor(x / 2.5), b = Math.floor(z / 2.5); for (let i = a - 1; i <= a + 1; i++) for (let j = b - 1; j <= b + 1; j++) { const c = this.grid.get(i * 65536 + j); if (c) for (const p of c) L.push(p); } return L; }
  kill(i) { const a = this.list[i]; this.api.gone(a); a.dead = true; this.list[i] = this.list[this.list.length - 1]; this.list.pop(); }
  update(dt) {
    const A = this.api, C = this.ctx.camera.position, ground = this.ctx.services.get('ground'), P = this.ctx.services.get('player'), r = this.r; this.clock += dt; this.tAct += dt;
    if (!this.G.edges.size) return; const jump = Math.hypot(C.x - this.at[0], C.z - this.at[1]); if (jump > 15 || this.ver !== this.G.version || this.tAct > 4) { if (jump > 150 || this.ver !== this.G.version) this.warm = 3; this.refresh(C.x, C.z, A.R); }
    const goal = Math.min(A.limit, Math.round(this.want)); if (this.list.length < goal) this.spawn(this.warm > 0 ? goal - this.list.length + 8 : 3, this.warm > 0); if (this.warm > 0) this.warm--;
    this.grid.clear(); for (const a of this.list) { const k = Math.floor(a.x / 2.5) * 65536 + Math.floor(a.z / 2.5); let c = this.grid.get(k); if (!c) this.grid.set(k, c = []); c.push(a); }
    const eyeY = this.ctx.heightAt(C.x, C.z), solid = C.y - eyeY < 3.2; let over = this.list.length - goal * 1.15;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const a = this.list[i], dx0 = a.x - C.x, dz0 = a.z - C.z, D = a.dist = Math.hypot(dx0, dz0); a.life -= dt;
      if (D > A.R + 22 || a.e.dead || ((a.life < 0 || over > 0) && (D > 90 || !A.visible(a.x, a.y + 1, a.z)))) { this.kill(i); over--; continue; }
      if (a.lead && a.lead.dead) { a.lead = null; a.lf = .3; a.next = null; }
      let tx = 0, tz = 0, sp = 0;
      if (a.st === 'walk') {
        if (a.lead) { const l = a.lead; a.e = l.e; a.dir = l.dir; a.s = l.s; const hx = Math.sin(l.h), hz = Math.cos(l.h), gx = l.x - hz * .62 * a.side + hx * (l.v * .5 - .05), gz = l.z + hx * .62 * a.side + hz * (l.v * .5 - .05); tx = gx - a.x; tz = gz - a.z; const m = Math.hypot(tx, tz), ahead = tx * hx + tz * hz; sp = l.v < .1 && m < .45 ? 0 : Math.max(0, Math.min(l.want * 1.35, l.v + (ahead - l.v * .5) * 1.3)); if (sp < .12 && m < .5) sp = 0; if (m > 7) { a.lead = null; a.lf = .3; } }
        else {
          const e = a.e; if (!a.next && a.s > e.L - 3.5) a.next = this.pickNext(a); let hold = false; const f = a.next?.[0];
          if (f && f.k === 1 && f.sig >= 0 && e.k !== 1) { const g = e.L - a.s; if (g < (a.gap ||= .5 + r() * 1.9)) { if (a.go === undefined || a.go > 0) { const w = this.walk(f); if (w === 'w') { if (a.go === undefined) a.go = 0; a.go -= dt; if (a.go > 0) hold = true; } else { hold = true; a.go = .2 + r() * 1.1; } } } }
          if (a.s >= e.L && !hold && a.next) { const [n, d] = a.next; a.s = Math.min(n.L * .5, a.s - e.L); a.e = n; a.dir = d; a.next = null; a.gap = 0; a.go = undefined; }
          along(a.e, a.dir, a.s + 1.1, o); const h = Math.max(.12, a.e.w / 2 - .4) * a.lf; tx = o[0] - o[4] * h - a.x; tz = o[1] + o[3] * h - a.z; sp = hold ? 0 : a.want * (a.e.k === 4 ? .6 : 1); a.held = hold; if (hold) { a.hx = o[3]; a.hz = o[4]; }
        }
        const m = Math.hypot(tx, tz) || 1; let ux = tx / m, uz = tz / m, px = 0, pz = 0;
        for (const b of this.near(a.x, a.z)) { if (b === a) continue; const dx = a.x - b.x, dz = a.z - b.z, d = Math.hypot(dx, dz) || .01; if (d > 1.9) continue; const pair = b.lead === a || a.lead === b, rr = pair ? .42 : .62; if (d < rr) { px += dx / d * (rr - d) * 3; pz += dz / d * (rr - d) * 3; } if (sp > 0 && !pair) { const fw = -(dx * ux + dz * uz) / d; if (fw > .55) { const rel = (a.vx - b.vx) * ux + (a.vz - b.vz) * uz; if (rel > .1) { const s = (dx * -uz + dz * ux) >= 0 ? 1 : -1, w = (1.9 - d) * fw * .75; px += -uz * s * w; pz += ux * s * w; if (d < .95 && !b.dead && a.dir === b.dir) sp = Math.min(sp, Math.max(.35, b.v)); } } } }
        if (solid && D < 1.7) { const w = (1.7 - D) * 1.6, s = (dx0 * -uz + dz0 * ux) >= 0 ? 1 : -1; px += -uz * s * w + dx0 / (D || 1) * w * .5; pz += ux * s * w + dz0 / (D || 1) * w * .5; }
        let vx = ux * sp + px, vz = uz * sp + pz; const vm = Math.hypot(vx, vz), mx = Math.max(sp * 1.15, .5); if (vm > mx) { vx *= mx / vm; vz *= mx / vm; } if (sp === 0 && vm < .2) vx = vz = 0;
        const k = 1 - Math.exp(-dt * 5); a.vx += (vx - a.vx) * k; a.vz += (vz - a.vz) * k; let v = Math.hypot(a.vx, a.vz); if (v < .06) { v = 0; if (sp === 0) a.vx = a.vz = 0; } a.v = v; a.x += a.vx * dt; a.z += a.vz * dt; if (!a.lead) { along(a.e, a.dir, a.s, q); a.s += Math.max(sp > 0 ? .15 : 0, a.vx * q[3] + a.vz * q[4]) * dt; }
        const th = v > .25 ? Math.atan2(a.vx, a.vz) : a.lead && a.lead.v < .1 ? Math.atan2(a.lead.x - a.x, a.lead.z - a.z) : a.held ? Math.atan2(a.hx, a.hz) : a.h; let dh = ((th - a.h + Math.PI) % PI2 + PI2) % PI2 - Math.PI; a.h += dh * (1 - Math.exp(-dt * 6));
        A.clip(a, v > .22 ? (a.jog ? (v > 1.7 ? 'run' : 'walk') : a.gait) : v < .12 ? a.rest : a.cn);
      }
      along(a.e, a.dir, a.s, q); let y = a.e.deck ? this.ctx.heightAt(q[0], q[1]) + q[2] : ground?.surfaceY ? ground.surfaceY(a.x, a.z) : this.ctx.heightAt(a.x, a.z) + (a.e.k === 1 ? .02 : .15); a.y = Number.isFinite(a.y) ? a.y + (y - a.y) * (1 - Math.exp(-dt * 14)) : y;
      A.draw(a, dt);
    }
  }
}
