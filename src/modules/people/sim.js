// Pedestrian behaviour: spawn by place and hour, walk the graph, wait for signals, keep clear of each other and of the player.
import { along } from './graph.js';
import { Footing } from './footing.js';
import { Life } from './life.js';
const bump = (h, c, w) => { let d = Math.abs(h - c); d = Math.min(d, 24 - d); return Math.exp(-(d * d) / (w * w)); }, PI2 = Math.PI * 2;
const inPoly = (p, x, z) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i][1] > z) !== (p[j][1] > z) && x < (p[j][0] - p[i][0]) * (z - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) c = !c; return c; }, inBB = (b, x, z) => x >= b[0] && x <= b[2] && z >= b[1] && z <= b[3];
// open squares, in the 18 degree street frame [a0, a1, q0, q1, people at the busiest hour]; Sankofa Square leaves its fountain rows free
const C18 = Math.cos(Math.PI / 10), S18 = Math.sin(Math.PI / 10), SQUARES = [[930, 978, -1294, -1271, 34], [930, 975, -1261, -1249, 18], [540, 650, -1038, -965, 30]];
const NONE = [], NOWHERE = { k: 3, w: 4, L: 1, deck: false, dead: false }, o = [0, 0, 0, 0, 0], q = [0, 0, 0, 0, 0];
export class Sim {
  constructor(ctx, G, rnd, api) { Object.assign(this, { ctx, G, r: rnd, api }); this.list = []; this.spots = []; this.act = []; this.cum = []; this.total = 0; this.at = [1e9, 0]; this.ver = -1; this.tAct = 0; this.grid = new Map(); this.sigs = null; this.clock = 0; this.warm = 0; this.NOWHERE = NOWHERE; this.F = new Footing(ctx); this.life = new Life(this); ctx.loadJSON('data/furniture/signals.json').then(d => { this.sigs = d?.signals || []; }); }
  /** people per 100 m of edge at this hour */
  weights() {
    const e = this.ctx.env, h = e.time, wd = e.date.getDay() % 6 !== 0, wet = 1 - .45 * Math.min(1, e.rain || 0), cold = e.season === 'winter' ? .75 : 1, day = Math.max(0, Math.min(1, (h - 6.5) / 3)) * Math.max(0, Math.min(1, (23.3 - h) / 3));
    return [day * (.55 + .45 * bump(h, 15, 4.5)) * wet * cold, (wd ? .015 + .05 * day + bump(h, 8.7, 1.1) + 1.0 * bump(h, 12.6, 1) + 1.1 * bump(h, 17.1, 1.1) + .35 * bump(h, 14.5, 3) : .08 * day) * wet, (bump(h, 23, 3.2) + .4 * bump(h, 19, 2)) * wet, (e.season === 'summer' ? 1 : e.season === 'winter' ? .25 : .6) * wet * wet * (bump(h, 17.5, 4) + .6 * bump(h, 8, 2.2)), .03 + .5 * day * cold];
  }
  refresh(cx, cz, R) {
    const w = this.weights(); this.W = w; this.act.length = 0; this.cum.length = 0; let T = 0, want = 0; this.F.plan(this.G.edges, cx, cz, R + 35);
    for (const e of this.G.edges) { const d = Math.hypot(e.mx - cx, e.mz - cz) - e.L * .5; if (d > R || e.L < 1 || e.lost || !e.hy) continue; let c = 0; for (let i = 0; i < 5; i++) c += e.d[i] * w[i]; if (e.k === 1) c *= .5; if (e.k === 4) c *= .4; c *= Math.min(1.3, e.w / 3.2); e.crowd = c; const n = c * e.L / 100; want += n; T += n * Math.min(1, (25 / Math.max(d, 1)) ** 1.3); this.act.push(e); this.cum.push(T); }
    // places to stand: park grass, squares (transit stops: life.js)
    const S = this.spots = [], hot = Math.max(...w.slice(0, 3)), sun = w[3] * (this.ctx.env.season === 'summer' ? 1 : .2);
    if (sun > .1) for (const t of this.G.tiles.values()) for (let i = 0; i < t.spots.length; i += 2) if (Math.abs(t.spots[i] - cx) < R && Math.abs(t.spots[i + 1] - cz) < R && this.r() < sun * .4) S.push([t.spots[i], t.spots[i + 1], 0]);
    const gr = this.ctx.services.get('ground'); if (gr?.classAt && hot > .2) for (let i = 0; i < 70; i++) { const a = this.r() * PI2, d = R * Math.sqrt(this.r()) * .8, x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d; if (gr.classAt(x, z) === 'plaza' && this.standable(x, z)) S.push([x, z, 0]); }
    for (const [a0, a1, q0, q1, n] of SQUARES) { const m = [(a0 + a1) / 2, (q0 + q1) / 2]; if (Math.hypot(m[0] * C18 + m[1] * S18 - cx, -m[0] * S18 + m[1] * C18 - cz) < R + 20) for (let i = 0; i < n * hot; i++) { const a = a0 + (a1 - a0) * this.r(), b = q0 + (q1 - q0) * this.r(); S.push([a * C18 + b * S18, -a * S18 + b * C18, 0]); } }
    want += S.length; this.total = T; this.want = want; this.at = [cx, cz]; this.ver = this.G.version; this.tAct = 0;
  }
  /** somebody who has just stepped into a wall goes back and slides along it */
  wall(a, D) {
    if (a.hot > 0) a.hot--; if (!this.solid(a.x, a.z, a.y)) { a.ox = a.x; a.oz = a.z; if (a.hit > 0) a.hit -= .25; return; }
    if (a.ox === undefined) { const e = a.e, n = e.bad = (e.bad || 0) + 1; if (n > 2 && e.k !== 1) { e.lost = true; e.crowd = 0; } if (a.st === 'walk') { if (!this.api.visible(a.x, a.y + 1, a.z)) a.gone = true; else if (!a.lead) a.lf = 0; else a.side = -a.side; } return; }
    if ((a.hit = (a.hit || 0) + 1) > 40 && a.st === 'walk' && !a.lead) { a.hit = 0; a.dir = -a.dir; a.s = Math.max(0, a.e.L - a.s); a.next = null; a.gap = 0; a.go = undefined; a.lf = (this.r() - .5) * 1.4; }      // a hoarding right across the pavement: turn round
    if (!(a.hot > 0) && !a.lead) a.lf *= -.6; a.hot = D < 80 ? 40 : 0; const x = a.x, z = a.z; if (!this.solid(x, a.oz, a.y)) { a.z = a.oz; a.vz = 0; a.ox = x; } else if (!this.solid(a.ox, z, a.y)) { a.x = a.ox; a.vx = 0; a.oz = z; } else { a.x = a.ox; a.z = a.oz; a.vx *= .3; a.vz *= .3; }
  }
  /** at a carriageway without a signal: look, go when nothing comes. On an unmarked one for ever so long, then turn back; at a marked crossing cars give way after a moment. Returns true while waiting. a.eyes: 0 not there yet, 1 waiting, 2 has looked and goes */
  look(a, e, f, dt) {
    const F = this.F, g = F.ahead(e, a.dir, a.s), mark = g > 1; if (mark && !(f && f.k === 1 && f.sig < 0 && e.L - a.s < 1)) { a.eyes = 0; return false; } if (a.eyes === 2 || g < -.6) { a.eyes = 2; return false; }
    if (!a.eyes) { a.eyes = 1; a.tl = 0; a.tw = .25 + this.r() * .8; } a.tl += dt; if ((a.tw -= dt) > 0) return true; a.tw = .3; const w = mark ? f.L : F.width; if (mark) along(f, this.G.nodes.get(f.a) === this.G.nodes.get(a.dir > 0 ? e.b : e.a) ? 1 : -1, 0, q); else along(e, a.dir, a.s, q);
    if (F.safe(a.x, a.z, q[3], q[4], w, this.ctx.services.get('roads')?.vehiclesNear?.(a.x, a.z, 48) || NONE) || (mark && a.tl > 2.5)) { a.eyes = 2; return false; } if (!mark && a.tl > 14) { a.eyes = 0; a.dir = -a.dir; a.s = e.L - a.s; a.next = null; a.gap = 0; a.go = undefined; } return true;
  }
  sample() { let a = 0, b = this.cum.length - 1; const x = this.r() * this.total; while (a < b) { const m = (a + b) >> 1; if (this.cum[m] < x) a = m + 1; else b = m; } return this.act[a]; }
  walk(e, arm) { const R = this.ctx.services.get('roads'), s = this.sigs?.[e.sig]; if (!s) return 'w'; if (R?.walkState) { const w = R.walkState(s.id, e.arm); if (w) return w.state; } const u = (this.clock + s.offset) % s.cycle, a = s.split * s.cycle, ph = u < a ? 0 : 1, left = ph ? s.cycle - u : a - u; return s.arms[e.arm]?.p === ph ? 'd' : left > 18 ? 'w' : 'd'; }
  pickNext(a) {
    const e = a.e, N = this.G.nodes.get(a.dir > 0 ? e.b : e.a); if (!N) return null; along(e, a.dir, e.L, q); const hx = q[3], hz = q[4]; let best = null, T = 0; if (a.home === undefined) a.home = 0;
    for (const f of N.e) { if (f === e || f.L < .2 || f.lost || !f.hy) continue; const d = this.G.nodes.get(f.a) === N ? 1 : -1; along(f, d, Math.min(1, f.L), q); const n0 = N, c = (q[0] - n0.x) * hx + (q[1] - n0.z) * hz, l = Math.hypot(q[0] - n0.x, q[1] - n0.z) || 1, k = c / l; let w = (f.crowd + .6) * (k < -.5 ? .03 : k < .3 ? .35 : 1.6); if (f.runs) w *= .3; if (a.jog) w *= 1 + f.d[3] / 12; if (f.k === 4) w *= .35; T += w; if (this.r() * T < w) best = [f, d]; }
    return best || [e, -a.dir];
  }
  place(a, e, dir, s) { a.e = e; a.dir = dir; a.s = s; a.next = null; along(e, dir, s, o); const h = Math.max(.15, e.w / 2 - .4); a.lf = (this.r() < .78 ? .15 + .8 * this.r() : -.1 - .7 * this.r()); const u = this.F.lane(e, dir, s, a.lf * h); a.ox = undefined; a.x = o[0] - o[4] * u; a.z = o[1] + o[3] * u; a.h = Math.atan2(o[3], o[4]); a.y = NaN; a.vx = o[3]; a.vz = o[4]; }
  spawn(n, far) {
    const t0 = performance.now();      // a street is filled over several frames
    const A = this.api, C = this.ctx.camera.position;
    for (let k = 0; k < n; k++) {
      if (k > 4 && performance.now() - t0 > 1) return;
      if (this.list.length >= A.cap - 3) return; if (this.spots.length && this.still < Math.min(this.spots.length, A.limit * .28) && this.r() < Math.min(.22, this.spots.length / 40)) { this.wait(far); continue; } const e = this.sample(); if (!e || (e.k === 1 && !far)) continue; const s = this.r() * e.L; if (e.k !== 1 && this.F.ahead(e, 1, s) <= 0) continue; along(e, 1, s, o); const d = Math.hypot(o[0] - C.x, o[1] - C.z); if (d > A.R || d < 1.5 || (!far && d < A.R * .82 && A.visible(o[0], this.ctx.heightAt(o[0], o[1]) + 1, o[1]))) continue;
      const W = this.W, biz = e.d[1] * W[1], all = e.crowd / Math.min(1.3, e.w / 3.2) + .01, rain = (this.ctx.env.rain || 0) > .15, r = this.r(), stand = e.k !== 1 && e.k !== 4 && e.w > 2.6 && e.d[0] + e.d[2] > 14 && r < .2;
      const kind = rain && this.r() < .5 ? 'rain' : !stand && !rain && this.r() < .5 * e.d[3] * W[3] / all ? 'jog' : this.r() < biz / all ? 'biz' : 'casual';
      if (stand) {
        const m = this.r() < .4 ? 1 : this.r() < .7 ? 2 : 3, side = this.r() < .5 ? -1 : 1, hw = Math.max(.1, e.w / 2 - .4 - (m > 1 ? .42 + .08 * m : 0)), gx = o[0] - o[4] * side * hw, gz = o[1] + o[3] * side * hw, a0 = this.r() * PI2; if (this.busy(gx, gz, 1.3) || !this.standable(gx, gz, this.F.height(e, 1, s))) continue;
        const fresh = []; for (let i = 0; i < m; i++) { const a = this.make(kind === 'jog' ? 'casual' : kind); if (!a) return; const t = a0 + i / m * PI2 + (this.r() - .5) * .5, rr = m > 1 ? .42 + .08 * m : 0; a.e = e; a.dir = 1; a.s = s; a.x = gx + Math.sin(t) * rr; a.z = gz + Math.cos(t) * rr; a.y = NaN; a.lf = 0; a.h = m > 1 ? t + Math.PI + (this.r() - .5) * .4 : Math.atan2(o[4] * side, -o[3] * side) + (this.r() - .5); a.st = 'stand'; a.vx = a.vz = a.v = 0; a.life = 40 + this.r() * 120; a.base = a.full ? a.rest : m > 1 && i % 2 === 0 ? 'talk' : m > 1 && this.r() < .5 ? 'talk2' : this.r() < .5 ? 'idle' : 'idle2'; A.clip(a, a.base, true); fresh.push(a); }
        fresh.forEach(a => this.settle(a)); continue;
      }
      const a = this.make(kind); if (!a) return; this.place(a, e, this.r() < .5 ? 1 : -1, s); a.st = 'walk'; a.jog = kind === 'jog'; a.want = a.jog ? 2.5 + this.r() * .8 : (a.look.old ? .95 : 1.22) + this.r() * .32; a.v = a.want; A.clip(a, a.jog ? 'run' : a.gait, true); a.life = 1e9;
      if (!a.jog && this.r() < .3) { const b = this.make(this.r() < .12 ? 'kid' : kind); if (b) { a.pal = b; b.lead = a; b.side = this.r() < .5 ? 1 : -1; { const u = a.lf * Math.max(.15, e.w / 2 - .4); if (Math.abs(this.F.lane(e, a.dir, s, u + .6 * b.side) - u - .6 * b.side) > .1) b.side = -b.side; } b.e = e; b.dir = a.dir; b.s = a.s; b.x = a.x - o[4] * .6 * b.side; b.z = a.z + o[3] * .6 * b.side; b.h = a.h; b.y = NaN; b.vx = a.vx; b.vz = a.vz; b.st = 'walk'; b.want = b.v = a.want; b.life = 1e9; A.clip(b, b.gait, true); a.want = Math.min(a.want, 1.3); } }
    }
  }
  /** inside something one cannot walk through (rooms and covered streets are open, as they are for the player) */
  solid(x, z, base) { const K = this.ctx.collision, W = this.F.W; if (K) for (const s of K.at(K.grid, x, z)) if (inBB(s.bb, x, z) && (s.y0 ?? -1e9) < base + 1.6 && (s.y1 ?? 1e9) > base + .3 && inPoly(s.poly, x, z) && !W.passage(s, x, z, base)) return true; return false; }
  /** somewhere to stop: paved, clear, not on a bench or planter. y: height of the feet nearby */
  standable(x, z, y = this.ctx.heightAt(x, z) + .1) { const F = this.F, f = F.feet(x, z, y, .6), k = F.kind; if (Math.abs(f - y) > .7 || (k === 'solid' && f - F.W.gy > .1) || !F.clear(x, z, f, .33) || F.low(x, z, f)) return false; const c = this.ctx.services.get('ground')?.classAt?.(x, z); return k !== 'terrain' && !/ballast|rail/.test(c) || !c || !/road|service|asphalt|water|rail|track|bike|cycle|crosswalk|lane|parking|drive|curb|kerb|ballast/i.test(c); }
  /** height under somebody, asked again when they have moved; near the viewer also a step ahead, so that a foot is on the kerb before the body is, and the body leans into the slope */
  foot(a, D, dt) {
    const F = this.F, mv = Math.abs(a.x - a.qx) + Math.abs(a.z - a.qz); if (a.y === a.y && mv < (D < 40 ? .16 : D < 90 ? .4 : .8) && (this.fr + a.i * 7) % 97) return a.ty; a.qx = a.x; a.qz = a.z;
    const w = a.st === 'walk' && !a.lead ? F.height(a.e, a.dir, a.s) : NaN, ref = a.y === a.y ? a.y : w === w ? w : this.ctx.heightAt(a.x, a.z) + .1; let y = F.feet(a.x, a.z, ref, .55), g = 0; if (F.kind === 'solid' && y - ref > .1) y = ref; if (Math.abs(y - ref) > 1.1 && Math.abs(w - ref) < .8) y = w;      // a hole in the deck's outline
    if (D < 90) { if (a.v > .3) { const L = .3, q = F.feet(a.x + Math.sin(a.h) * L, a.z + Math.cos(a.h) * L, y, .5), d = q - y; if (F.kind !== 'solid') { if (Math.abs(d) < .1) g = d / L; else if (d > 0 && d < .5) y = a.v < 1 ? y + d * .5 : q; } } else g = a.sl || 0; } a.tg = g; return a.ty = y;
  }
  /** somebody waiting at a stop, or a small group on the grass */
  wait(far) {
    const [x, z, stop, fc] = this.spots[Math.floor(this.r() * this.spots.length)], A = this.api, C = this.ctx.camera.position, r = this.r, d = Math.hypot(x - C.x, z - C.z); if (d < 2 || (!far && d < A.R * .82 && A.visible(x, this.ctx.heightAt(x, z) + 1, z))) return;
    const m = stop ? 1 : 1 + Math.floor(r() * 3), a0 = r() * PI2, fresh = []; this.still++; if (this.busy(x, z, stop ? .7 : 1.6)) return; for (let i = 0; i < m; i++) { const t = a0 + i / m * PI2, rr = stop ? .1 : m > 1 ? .55 : 0, gx = x + Math.sin(t) * rr, gz = z + Math.cos(t) * rr; if (!this.standable(gx, gz)) continue; const a = this.make((this.ctx.env.rain || 0) > .15 ? 'rain' : 'casual'); if (!a) return; a.e = NOWHERE; a.dir = 1; a.s = 0; a.x = gx; a.z = gz; a.y = NaN; a.h = stop ? fc + (r() - .5) * .9 : m > 1 ? t + Math.PI + (r() - .5) * .4 : r() * PI2; a.st = 'stand'; a.vx = a.vz = a.v = 0; a.life = 30 + r() * 150; a.stop = stop || null; a.base = a.full || m === 1 ? a.rest : i % 2 ? 'talk2' : 'talk'; A.clip(a, a.base, true); fresh.push(a); }
    fresh.forEach(a => this.settle(a));
  }
  toRoad(x, z) { const n = this.ctx.services.get('roads')?.nearest?.(x, z); return n ? Math.atan2(n.x - x, n.z - z) : this.r() * PI2; }
  make(kind, from, rail) { const a = this.api.make(kind, from, rail); if (a) this.list.push(a); return a; }
  /** make a newcomer visible to near() before the next grid rebuild */
  settle(a) { const k = Math.floor(a.x / 2.5) * 65536 + Math.floor(a.z / 2.5); let c = this.grid.get(k); if (!c) this.grid.set(k, c = []); c.push(a); }
  busy(x, z, r) { const l = this.near(x, z); for (const b of l) if ((b.x - x) ** 2 + (b.z - z) ** 2 < r * r) return true; return false; }
  near(x, z) { const L = this._n || (this._n = []); L.length = 0; const a = Math.floor(x / 2.5), b = Math.floor(z / 2.5); for (let i = a - 1; i <= a + 1; i++) for (let j = b - 1; j <= b + 1; j++) { const c = this.grid.get(i * 65536 + j); if (c) for (const p of c) L.push(p); } return L; }
  kill(i) { const a = this.list[i]; this.api.gone(a); a.dead = true; this.list[i] = this.list[this.list.length - 1]; this.list.pop(); }
  update(dt0) {
    let dt = dt0; this.fr = (this.fr | 0) + 1;
    const A = this.api, C = this.ctx.camera.position, ground = this.ctx.services.get('ground'), P = this.ctx.services.get('player'), r = this.r; this.clock += dt; this.tAct += dt;
    if (!this.G.edges.size) return; const jump = Math.hypot(C.x - this.at[0], C.z - this.at[1]); if (jump > 15 || this.ver !== this.G.version || this.tAct > (this.F.softs ? 1 : 4)) { if (jump > 150 || this.ver !== this.G.version) this.warm = this.list.length < 30 ? 40 : 3; this.refresh(C.x, C.z, A.R); }
    { const F = this.F, n = F.run(this.warm > 0 ? 7 : .08); if (n && (F.changed || this.warm > 0) && (!F.queue.length || (this.tSur = (this.tSur | 0) + 1) % 20 === 0)) { F.changed = false; this.refresh(C.x, C.z, A.R); } if (this.warm > 0 && F.left && this.tAct < 9) this.warm = Math.max(this.warm, 40); }
    this.still = 0; for (const a of this.list) if (a.e === NOWHERE) this.still++; const goal = Math.min(A.limit, Math.round(this.want)); if (this.list.length < goal) this.spawn(this.warm > 0 ? goal - this.list.length + 8 : 3, this.warm > 0); if (this.warm > 0) this.warm = Math.min(this.warm - 1, this.list.length >= goal ? 2 : 99);
    this.life.update(dt); this.grid.clear(); for (const a of this.list) { const k = Math.floor(a.x / 2.5) * 65536 + Math.floor(a.z / 2.5); let c = this.grid.get(k); if (!c) this.grid.set(k, c = []); c.push(a); }
    const eyeY = this.ctx.heightAt(C.x, C.z), body = P?.mode === 'walk' && !this.ctx.params?.has('shot') ? P.position : C, solid = body.y - eyeY < 3.2; let over = this.list.length - goal * 1.15; const TV = this.life.trams(C), F = this.F;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const a = this.list[i], dx0 = a.x - C.x, dz0 = a.z - C.z, D = a.dist = Math.hypot(dx0, dz0); if (D > 45 && a.y === a.y && (this.fr + a.i) & 1) { a.lag = dt0; continue; } dt = dt0 + (a.lag || 0); a.lag = 0; a.life -= dt;      // far people move every other frame
      if (D > A.R + 22 || a.e.dead || ((a.life < 0 && !a.after || over > 0 && a.st !== 'go') && (D > A.R * .8 || !A.visible(a.x, a.y + 1, a.z)))) { this.kill(i); over--; continue; }
      if (a.st === 'stand') { if (!a.plat && !a.after && (this.fr + a.i) % 90 === 0 && !this.standable(a.x, a.z)) { this.kill(i); continue; } if (a.after) this.life.still(a, dt); if (a.face !== undefined) { const dh = ((a.face - a.h + Math.PI) % PI2 + PI2) % PI2 - Math.PI; a.h += dh * (1 - Math.exp(-dt * 4)); } } if (a.gone) { this.kill(i); continue; }
      if (a.lead && a.lead.dead) { a.lead = null; a.lf = .3; a.next = null; }
      let tx = 0, tz = 0, sp = 0;
      if (a.st === 'walk' || a.st === 'go') {
        if (a.st === 'go') { const g = this.life.steer(a, dt); if (!g) { this.kill(i); continue; } tx = g[0]; tz = g[1]; sp = g[2]; }
        else if (a.lead) { const l = a.lead; a.e = l.e; a.dir = l.dir; a.s = l.s; const hx = Math.sin(l.h), hz = Math.cos(l.h), gx = l.x - hz * .62 * a.side + hx * (l.v * .5 - .05), gz = l.z + hx * .62 * a.side + hz * (l.v * .5 - .05); tx = gx - a.x; tz = gz - a.z; const m = Math.hypot(tx, tz), ahead = tx * hx + tz * hz; sp = l.v < .1 && m < .45 ? 0 : Math.max(0, Math.min(l.want * 1.35, l.v + (ahead - l.v * .5) * 1.3)); if (sp < .12 && m < .5) sp = 0; if (m > 7) { a.lead = null; a.lf = .3; } }
        else {
          const e = a.e; if (!a.next && a.s > e.L - 3.5) a.next = this.pickNext(a); let hold = false; const f = a.next?.[0];
          if (f && f.k === 1 && f.sig >= 0 && e.k !== 1) { const g = e.L - a.s; if (g < (a.gap ||= .5 + r() * 1.9)) { if (a.go === undefined || a.go > 0) { const w = this.walk(f); if (w === 'w') { if (a.go === undefined) a.go = 0; a.go -= dt; if (a.go > 0) hold = true; } else { hold = true; a.go = .2 + r() * 1.1; } } } }
          if (!hold && (e.runs || f && f.k === 1 && f.sig < 0 && e.k !== 1 && e.L - a.s < 1)) hold = this.look(a, e, f, dt); else if (a.eyes && e.k !== 1) a.eyes = 0;
          if (a.s >= e.L && !hold && a.next) { const [n, d] = a.next; a.s = Math.min(n.L * .5, a.s - e.L); a.e = n; a.dir = d; a.next = null; a.gap = 0; a.go = undefined; }
          along(a.e, a.dir, a.s + 1.1, o); let h = Math.max(.12, a.e.w / 2 - .4) * a.lf; if (D < 90 && (this.fr + a.i) % 14 === 0 && this.solid(o[0] - o[4] * h, o[1] + o[3] * h, a.y)) { a.lf *= -.6; h *= -.6; } h = F.lane(a.e, a.dir, a.s + 1.1, h); tx = o[0] - o[4] * h - a.x; tz = o[1] + o[3] * h - a.z; sp = hold ? 0 : a.want * (a.e.k === 4 ? .6 : 1); a.held = hold; if (hold) { a.hx = o[3]; a.hz = o[4]; }
        }
        const m = Math.hypot(tx, tz) || 1; let ux = tx / m, uz = tz / m, px = 0, pz = 0;
        if (TV.length && (sp > 0 || a.held) && a.st === 'walk' && D < 100) { const w = this.life.blocked(TV, a.x, a.z, ux, uz); if (w === 1 && sp > 0) { sp = 0; a.held = true; a.hx = ux; a.hz = uz; } else if (w === 2) { sp = 2.3; a.held = false; } }
        if (!a.ghost) for (const b of this.near(a.x, a.z)) { if (b === a) continue; const dx = a.x - b.x, dz = a.z - b.z, d = Math.hypot(dx, dz) || .01; if (d > 1.9) continue; const pair = b.lead === a || a.lead === b, rr = pair ? .42 : .62; if (d < rr) { px += dx / d * (rr - d) * 3; pz += dz / d * (rr - d) * 3; } if (sp > 0 && !pair) { const fw = -(dx * ux + dz * uz) / d; if (fw > .55) { const rel = (a.vx - b.vx) * ux + (a.vz - b.vz) * uz; if (rel > .1) { const s = (dx * -uz + dz * ux) >= 0 ? 1 : -1, w = (1.9 - d) * fw * .75; px += -uz * s * w; pz += ux * s * w; if (d < .95 && !b.dead && a.dir === b.dir) sp = Math.min(sp, Math.max(.35, b.v)); } } } }
        const pX = a.x - body.x, pZ = a.z - body.z, pD = Math.hypot(pX, pZ); if (solid && pD < 1.7 && !a.ghost) { const w = (1.7 - pD) * 1.6, s = (pX * -uz + pZ * ux) >= 0 ? 1 : -1; px += -uz * s * w + pX / (pD || 1) * w * .5; pz += ux * s * w + pZ / (pD || 1) * w * .5; }
        let vx = ux * sp + px, vz = uz * sp + pz; const vm = Math.hypot(vx, vz), mx = Math.max(sp * 1.15, .5); if (vm > mx) { vx *= mx / vm; vz *= mx / vm; } if (sp === 0 && vm < .2) vx = vz = 0;
        const k = 1 - Math.exp(-dt * 5); a.vx += (vx - a.vx) * k; a.vz += (vz - a.vz) * k; let v = Math.hypot(a.vx, a.vz); if (v < .06) { v = 0; if (sp === 0) a.vx = a.vz = 0; } a.v = v; a.x += a.vx * dt; a.z += a.vz * dt; if (a.plat && !a.ghost && !a.car) { if (this.life.on(a)) { a.ox = a.x; a.oz = a.z; } else if (a.ox !== undefined) { a.x = a.ox; a.z = a.oz; } } else if (D < 150 && !a.ghost && v && (a.hot > 0 || (this.fr + a.i) % (D < 80 ? 4 : 12) === 0)) this.wall(a, D); if (a.st === 'walk' && (!a.lead || D < 90)) { along(a.e, a.dir, a.s, q); if (v && a.eyes !== 2 && a.e.lo) { const u = (a.x - q[0]) * -q[4] + (a.z - q[1]) * q[3], c = F.lane(a.e, a.dir, a.s, u) - u; if (c && c < 1.2 && c > -1.2) { const m = c * (1 - Math.exp(-dt * 7)); a.x -= q[4] * m; a.z += q[3] * m; } }      /* the crowd does not push anybody off the curb */ if (!a.lead) a.s += Math.max(sp > 0 ? .15 : 0, a.vx * q[3] + a.vz * q[4]) * dt; }
        const th = v > .25 ? Math.atan2(a.vx, a.vz) : a.lead && a.lead.v < .1 ? Math.atan2(a.lead.x - a.x, a.lead.z - a.z) : a.held ? Math.atan2(a.hx, a.hz) : a.h; let dh = ((th - a.h + Math.PI) % PI2 + PI2) % PI2 - Math.PI; a.h += dh * (1 - Math.exp(-dt * 6));
        A.clip(a, v > .22 ? (a.jog ? (v > 1.7 ? 'run' : 'walk') : a.gait) : v < .12 ? a.rest : a.cn);
      }
      const y = a.fy !== undefined ? a.fy : this.foot(a, D, dt); a.y = a.y === a.y ? a.y + (y - a.y) * (1 - Math.exp(-dt * 15)) : y; a.sl = a.fy !== undefined ? 0 : (a.sl || 0) + ((a.tg || 0) - (a.sl || 0)) * (1 - Math.exp(-dt * 9));
      A.draw(a, dt);
    }
  }
}
