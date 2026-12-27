// Pedestrian behaviour: spawn by place and hour, walk the graph, wait for signals, keep clear of each other and of the player.
import { along, level } from './graph.js';
import { Life } from './life.js';
const bump = (h, c, w) => { let d = Math.abs(h - c); d = Math.min(d, 24 - d); return Math.exp(-(d * d) / (w * w)); }, PI2 = Math.PI * 2;
const inPoly = (p, x, z) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i][1] > z) !== (p[j][1] > z) && x < (p[j][0] - p[i][0]) * (z - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) c = !c; return c; }, inBB = (b, x, z) => x >= b[0] && x <= b[2] && z >= b[1] && z <= b[3];
// open squares, in the 18 degree street frame [a0, a1, q0, q1, people at the busiest hour]; Sankofa Square leaves its fountain rows free
const C18 = Math.cos(Math.PI / 10), S18 = Math.sin(Math.PI / 10), SQUARES = [[930, 978, -1294, -1271, 34], [930, 975, -1261, -1249, 18], [540, 650, -1038, -965, 30]];
const NOWHERE = { k: 3, w: 4, L: 1, deck: false, dead: false }, o = [0, 0, 0, 0, 0], q = [0, 0, 0, 0, 0];
export class Sim {
  constructor(ctx, G, rnd, api) { Object.assign(this, { ctx, G, r: rnd, api }); this.list = []; this.spots = []; this.act = []; this.cum = []; this.total = 0; this.at = [1e9, 0]; this.ver = -1; this.tAct = 0; this.grid = new Map(); this.sigs = null; this.clock = 0; this.warm = 0; this.NOWHERE = NOWHERE; this.life = new Life(this); ctx.loadJSON('data/furniture/signals.json').then(d => { this.sigs = d?.signals || []; }); }
  /** people per 100 m of edge at this hour */
  weights() {
    const e = this.ctx.env, h = e.time, wd = e.date.getDay() % 6 !== 0, wet = 1 - .45 * Math.min(1, e.rain || 0), cold = e.season === 'winter' ? .75 : 1, day = Math.max(0, Math.min(1, (h - 6.5) / 3)) * Math.max(0, Math.min(1, (23.3 - h) / 3));
    return [day * (.55 + .45 * bump(h, 15, 4.5)) * wet * cold, (wd ? .015 + .05 * day + bump(h, 8.7, 1.1) + 1.0 * bump(h, 12.6, 1) + 1.1 * bump(h, 17.1, 1.1) + .35 * bump(h, 14.5, 3) : .08 * day) * wet, (bump(h, 23, 3.2) + .4 * bump(h, 19, 2)) * wet, (e.season === 'summer' ? 1 : e.season === 'winter' ? .25 : .6) * wet * wet * (bump(h, 17.5, 4) + .6 * bump(h, 8, 2.2)), .03 + .5 * day * cold];
  }
  refresh(cx, cz, R) {
    const w = this.weights(); this.W = w; this.act.length = 0; this.cum.length = 0; let T = 0, want = 0;
    for (const e of this.G.edges) { const d = Math.hypot(e.mx - cx, e.mz - cz) - e.L * .5; if (d < 150 && !e.deck && !e.lost && (e.seen === undefined || (e.k === 0 && e.L < 15 && this.r() < .12))) this.see(e); if (d > R || e.L < 1 || e.lost || (e.deck && !this.held(e))) continue; let c = 0; for (let i = 0; i < 5; i++) c += e.d[i] * w[i]; if (e.k === 1) c *= .5; if (e.k === 4) c *= .4; c *= Math.min(1.3, e.w / 3.2); e.crowd = c; const n = c * e.L / 100; want += n; T += n * Math.min(1, (25 / Math.max(d, 1)) ** 1.3); this.act.push(e); this.cum.push(T); }
    // places to stand: park grass, squares (transit stops: life.js)
    const S = this.spots = [], hot = Math.max(...w.slice(0, 3)), sun = w[3] * (this.ctx.env.season === 'summer' ? 1 : .2);
    if (sun > .1) for (const t of this.G.tiles.values()) for (let i = 0; i < t.spots.length; i += 2) if (Math.abs(t.spots[i] - cx) < R && Math.abs(t.spots[i + 1] - cz) < R && this.r() < sun * .4) S.push([t.spots[i], t.spots[i + 1], 0]);
    const gr = this.ctx.services.get('ground'); if (gr?.classAt && hot > .2) for (let i = 0; i < 70; i++) { const a = this.r() * PI2, d = R * Math.sqrt(this.r()) * .8, x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d; if (gr.classAt(x, z) === 'plaza' && !this.solid(x, z, this.ctx.heightAt(x, z))) S.push([x, z, 0]); }
    for (const [a0, a1, q0, q1, n] of SQUARES) { const m = [(a0 + a1) / 2, (q0 + q1) / 2]; if (Math.hypot(m[0] * C18 + m[1] * S18 - cx, -m[0] * S18 + m[1] * C18 - cz) < R + 20) for (let i = 0; i < n * hot; i++) { const a = a0 + (a1 - a0) * this.r(), b = q0 + (q1 - q0) * this.r(); S.push([a * C18 + b * S18, -a * S18 + b * C18, 0]); } }
    want += S.length; this.total = T; this.want = want; this.at = [cx, cz]; this.ver = this.G.version; this.tAct = 0;
  }
  /** a deck, landmark floor or the ground within reach of height y, else null */
  support(x, z, y) { let f = this.ctx.services.get('structures')?.deckAt?.(x, z, y - .4) ?? null; if (f === null || Math.abs(f - y) > 1.6) f = this.floor(x, z, y); if (f === null) { const g = this.ctx.services.get('ground'); f = g?.surfaceY ? g.surfaceY(x, z) : this.ctx.heightAt(x, z); if (!(Math.abs(f - y) < 1)) f = null; } return f; }
  /** has this bridge path something to stand on all the way? (checked once, when the bridges around it are loaded) */
  held(e) { if (e.lost !== undefined) return !e.lost; const D = this.ctx.services.get('structures')?.decks; if (!D) return true; for (const k of [0, e.n - 1]) if (!D.t.has(Math.floor(e.p[k * 3] / 1024) + '_' + Math.floor(e.p[k * 3 + 1] / 1024))) return true; let bad = 0; const n = Math.ceil(e.L / 2); for (let i = 0; i <= n; i++) { along(e, 1, e.L * i / n, q); if (this.support(q[0], q[1], level(e, 1, e.L * i / n, this.ctx)) === null) bad++; } e.lost = bad > 0; if (e.lost) e.crowd = 0; return !e.lost; }
  /** somebody who has just stepped into a wall goes back and slides along it */
  wall(a, D) {
    if (a.hot > 0) a.hot--; if (!this.solid(a.x, a.z, a.y)) { a.ox = a.x; a.oz = a.z; if (a.hit > 0) a.hit -= .25; return; }
    if (a.ox === undefined) { const e = a.e, n = e.bad = (e.bad || 0) + 1; if (n > 2 && e.k !== 1) { e.lost = true; e.crowd = 0; } if (a.st === 'walk') { if (!this.api.visible(a.x, a.y + 1, a.z)) a.gone = true; else if (!a.lead) a.lf = 0; else a.side = -a.side; } return; }
    if ((a.hit = (a.hit || 0) + 1) > 40 && a.st === 'walk' && !a.lead) { a.hit = 0; a.dir = -a.dir; a.s = Math.max(0, a.e.L - a.s); a.next = null; a.gap = 0; a.go = undefined; a.lf = (this.r() - .5) * 1.4; }      // a hoarding right across the pavement: turn round
    if (!(a.hot > 0) && !a.lead) a.lf *= -.6; a.hot = D < 80 ? 40 : 0; const x = a.x, z = a.z; if (!this.solid(x, a.oz, a.y)) { a.z = a.oz; a.vz = 0; a.ox = x; } else if (!this.solid(a.ox, z, a.y)) { a.x = a.ox; a.vx = 0; a.oz = z; } else { a.x = a.ox; a.z = a.oz; a.vx *= .3; a.vz *= .3; }
  }
  /** once per edge: mapped lines that run through a building, and the short 'sidewalk' pieces that are really in the middle of a road, are not walked */
  see(e) {      // (the ground answers with a guess while it is loading, so the short ones are asked about again now and then)
    if (e.k === 1) { e.seen = true; return; } if (e.k === 0 && e.L < 15 && (this.ctx.services.get('ground')?.classAt?.(e.mx, e.mz) ?? 'paving') === 'paving') return; e.seen = true; let wall = 0, road = 0; for (const f of [.2, .5, .8]) { along(e, 1, e.L * f, q); if (this.solid(q[0], q[1], this.ctx.heightAt(q[0], q[1]) + .15)) wall++; else if (e.k === 0 && e.L < 15 && !this.standable(q[0], q[1])) road++; }
    if (wall > 1 || road > 2) { e.lost = true; e.crowd = 0; }
  }
  sample() { let a = 0, b = this.cum.length - 1; const x = this.r() * this.total; while (a < b) { const m = (a + b) >> 1; if (this.cum[m] < x) a = m + 1; else b = m; } return this.act[a]; }
  walk(e, arm) { const R = this.ctx.services.get('roads'), s = this.sigs?.[e.sig]; if (!s) return 'w'; if (R?.walkState) { const w = R.walkState(s.id, e.arm); if (w) return w.state; } const u = (this.clock + s.offset) % s.cycle, a = s.split * s.cycle, ph = u < a ? 0 : 1, left = ph ? s.cycle - u : a - u; return s.arms[e.arm]?.p === ph ? 'd' : left > 18 ? 'w' : 'd'; }
  pickNext(a) {
    const e = a.e, N = this.G.nodes.get(a.dir > 0 ? e.b : e.a); if (!N) return null; along(e, a.dir, e.L, q); const hx = q[3], hz = q[4]; let best = null, T = 0; if (a.home === undefined) a.home = 0;
    for (const f of N.e) { if (f.seen === undefined && !f.deck) this.see(f); if (f === e || f.L < .2 || f.lost) continue; const d = this.G.nodes.get(f.a) === N ? 1 : -1; along(f, d, Math.min(1, f.L), q); const n0 = N, c = (q[0] - n0.x) * hx + (q[1] - n0.z) * hz, l = Math.hypot(q[0] - n0.x, q[1] - n0.z) || 1, k = c / l; let w = (f.crowd + .6) * (k < -.5 ? .03 : k < .3 ? .35 : 1.6); if (a.jog) w *= 1 + f.d[3] / 12; if (f.k === 4) w *= .35; T += w; if (this.r() * T < w) best = [f, d]; }
    return best || [e, -a.dir];
  }
  place(a, e, dir, s) { a.e = e; a.dir = dir; a.s = s; a.next = null; along(e, dir, s, o); const h = Math.max(.15, e.w / 2 - .4); a.lf = (this.r() < .78 ? .15 + .8 * this.r() : -.1 - .7 * this.r()); for (let i = 0; i < 4 && this.solid(o[0] - o[4] * a.lf * h, o[1] + o[3] * a.lf * h, this.ctx.heightAt(o[0], o[1])); i++) a.lf *= i === 3 ? 0 : -.6; a.ox = undefined; a.x = o[0] - o[4] * a.lf * h; a.z = o[1] + o[3] * a.lf * h; a.h = Math.atan2(o[3], o[4]); a.y = NaN; a.vx = o[3]; a.vz = o[4]; }
  spawn(n, far) {
    const t0 = performance.now();      // a street is filled over several frames
    const A = this.api, C = this.ctx.camera.position;
    for (let k = 0; k < n; k++) {
      if (k > 4 && performance.now() - t0 > 1) return;
      if (this.list.length >= A.cap - 3) return; if (this.spots.length && this.still < Math.min(this.spots.length, A.limit * .28) && this.r() < Math.min(.22, this.spots.length / 40)) { this.wait(far); continue; } const e = this.sample(); if (!e || (e.k === 1 && !far)) continue; const s = this.r() * e.L; along(e, 1, s, o); const d = Math.hypot(o[0] - C.x, o[1] - C.z); if (d > A.R || d < 1.5 || (!far && d < A.R * .82 && A.visible(o[0], this.ctx.heightAt(o[0], o[1]) + 1, o[1]))) continue;
      const W = this.W, biz = e.d[1] * W[1], all = e.crowd / Math.min(1.3, e.w / 3.2) + .01, rain = (this.ctx.env.rain || 0) > .15, r = this.r(), stand = e.k !== 1 && e.k !== 4 && e.w > 2.6 && e.d[0] + e.d[2] > 14 && r < .2;
      const kind = rain && this.r() < .5 ? 'rain' : !stand && !rain && this.r() < .5 * e.d[3] * W[3] / all ? 'jog' : this.r() < biz / all ? 'biz' : 'casual';
      if (stand) {
        const m = this.r() < .4 ? 1 : this.r() < .7 ? 2 : 3, side = this.r() < .5 ? -1 : 1, hw = Math.max(.1, e.w / 2 - .4 - (m > 1 ? .42 + .08 * m : 0)), gx = o[0] - o[4] * side * hw, gz = o[1] + o[3] * side * hw, a0 = this.r() * PI2; if (this.busy(gx, gz, 1.3) || !this.standable(gx, gz)) continue;
        const fresh = []; for (let i = 0; i < m; i++) { const a = this.make(kind === 'jog' ? 'casual' : kind); if (!a) return; const t = a0 + i / m * PI2 + (this.r() - .5) * .5, rr = m > 1 ? .42 + .08 * m : 0; a.e = e; a.dir = 1; a.s = s; a.x = gx + Math.sin(t) * rr; a.z = gz + Math.cos(t) * rr; a.y = NaN; a.h = m > 1 ? t + Math.PI + (this.r() - .5) * .4 : Math.atan2(o[4] * side, -o[3] * side) + (this.r() - .5); a.st = 'stand'; a.vx = a.vz = a.v = 0; a.life = 40 + this.r() * 120; a.base = a.full ? a.rest : m > 1 && i % 2 === 0 ? 'talk' : m > 1 && this.r() < .5 ? 'talk2' : this.r() < .5 ? 'idle' : 'idle2'; A.clip(a, a.base, true); fresh.push(a); }
        fresh.forEach(a => this.settle(a)); continue;
      }
      const a = this.make(kind); if (!a) return; this.place(a, e, this.r() < .5 ? 1 : -1, s); a.st = 'walk'; a.jog = kind === 'jog'; a.want = a.jog ? 2.5 + this.r() * .8 : (a.look.old ? .95 : 1.22) + this.r() * .32; a.v = a.want; A.clip(a, a.jog ? 'run' : a.gait, true); a.life = 1e9;
      if (!a.jog && this.r() < .3) { const b = this.make(this.r() < .12 ? 'kid' : kind); if (b) { a.pal = b; b.lead = a; b.side = this.r() < .5 ? 1 : -1; if (this.solid(a.x - o[4] * .6 * b.side, a.z + o[3] * .6 * b.side, this.ctx.heightAt(a.x, a.z))) b.side = -b.side; b.e = e; b.dir = a.dir; b.s = a.s; b.x = a.x - o[4] * .6 * b.side; b.z = a.z + o[3] * .6 * b.side; b.h = a.h; b.y = NaN; b.vx = a.vx; b.vz = a.vz; b.st = 'walk'; b.want = b.v = a.want; b.life = 1e9; A.clip(b, b.gait, true); a.want = Math.min(a.want, 1.3); } }
    }
  }
  /** walkable landmark floor at street level (squares, steps), else null */
  floor(x, z, base) { const K = this.ctx.collision; let y = null; if (K) for (const f of K.at(K.floors, x, z)) { if (!inBB(f.bb, x, z) || !inPoly(f.poly, x, z)) continue; const h = f.yAt ? f.yAt(x, z) : f.y; if (h < base + 1.4 && h > base - .6 && (y === null || h > y)) y = h; } return y; }
  solid(x, z, base) { const K = this.ctx.collision; if (K) for (const s of K.at(K.grid, x, z)) if (inBB(s.bb, x, z) && (s.y0 ?? -1e9) < base + 1.6 && (s.y1 ?? 1e9) > base + .4 && inPoly(s.poly, x, z)) return true; return false; }
  standable(x, z) { const b = this.ctx.heightAt(x, z); for (let i = 0; i < 4; i++) if (this.solid(x + [.35, -.35, 0, 0][i], z + [0, 0, .35, -.35][i], b)) return false; const c = this.ctx.services.get('ground')?.classAt?.(x, z); return !c || !/road|service|asphalt|water|rail|track|bike|cycle|crosswalk|lane|parking|drive|curb|kerb/i.test(c); }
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
    if (!this.G.edges.size) return; const jump = Math.hypot(C.x - this.at[0], C.z - this.at[1]); if (jump > 15 || this.ver !== this.G.version || this.tAct > 4) { if (jump > 150 || this.ver !== this.G.version) this.warm = this.list.length < 30 ? 40 : 3; this.refresh(C.x, C.z, A.R); }
    this.still = 0; for (const a of this.list) if (a.e === NOWHERE) this.still++; const goal = Math.min(A.limit, Math.round(this.want)); if (this.list.length < goal) this.spawn(this.warm > 0 ? goal - this.list.length + 8 : 3, this.warm > 0); if (this.warm > 0) this.warm = Math.min(this.warm - 1, this.list.length >= goal ? 2 : 99);
    this.life.update(dt); this.grid.clear(); for (const a of this.list) { const k = Math.floor(a.x / 2.5) * 65536 + Math.floor(a.z / 2.5); let c = this.grid.get(k); if (!c) this.grid.set(k, c = []); c.push(a); }
    const eyeY = this.ctx.heightAt(C.x, C.z), body = P?.mode === 'walk' && !this.ctx.params?.has('shot') ? P.position : C, solid = body.y - eyeY < 3.2; let over = this.list.length - goal * 1.15; const TV = this.life.trams(C);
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
          if (a.s >= e.L && !hold && a.next) { const [n, d] = a.next; a.s = Math.min(n.L * .5, a.s - e.L); a.e = n; a.dir = d; a.next = null; a.gap = 0; a.go = undefined; }
          along(a.e, a.dir, a.s + 1.1, o); let h = Math.max(.12, a.e.w / 2 - .4) * a.lf; if (D < 90 && (this.fr + a.i) % 14 === 0 && this.solid(o[0] - o[4] * h, o[1] + o[3] * h, a.y)) { a.lf *= -.6; h *= -.6; } tx = o[0] - o[4] * h - a.x; tz = o[1] + o[3] * h - a.z; sp = hold ? 0 : a.want * (a.e.k === 4 ? .6 : 1); a.held = hold; if (hold) { a.hx = o[3]; a.hz = o[4]; }
        }
        const m = Math.hypot(tx, tz) || 1; let ux = tx / m, uz = tz / m, px = 0, pz = 0;
        if (TV.length && (sp > 0 || a.held) && a.st === 'walk' && D < 100) { const w = this.life.blocked(TV, a.x, a.z, ux, uz); if (w === 1 && sp > 0) { sp = 0; a.held = true; a.hx = ux; a.hz = uz; } else if (w === 2) { sp = 2.3; a.held = false; } }
        if (!a.ghost) for (const b of this.near(a.x, a.z)) { if (b === a) continue; const dx = a.x - b.x, dz = a.z - b.z, d = Math.hypot(dx, dz) || .01; if (d > 1.9) continue; const pair = b.lead === a || a.lead === b, rr = pair ? .42 : .62; if (d < rr) { px += dx / d * (rr - d) * 3; pz += dz / d * (rr - d) * 3; } if (sp > 0 && !pair) { const fw = -(dx * ux + dz * uz) / d; if (fw > .55) { const rel = (a.vx - b.vx) * ux + (a.vz - b.vz) * uz; if (rel > .1) { const s = (dx * -uz + dz * ux) >= 0 ? 1 : -1, w = (1.9 - d) * fw * .75; px += -uz * s * w; pz += ux * s * w; if (d < .95 && !b.dead && a.dir === b.dir) sp = Math.min(sp, Math.max(.35, b.v)); } } } }
        const pX = a.x - body.x, pZ = a.z - body.z, pD = Math.hypot(pX, pZ); if (solid && pD < 1.7 && !a.ghost) { const w = (1.7 - pD) * 1.6, s = (pX * -uz + pZ * ux) >= 0 ? 1 : -1; px += -uz * s * w + pX / (pD || 1) * w * .5; pz += ux * s * w + pZ / (pD || 1) * w * .5; }
        let vx = ux * sp + px, vz = uz * sp + pz; const vm = Math.hypot(vx, vz), mx = Math.max(sp * 1.15, .5); if (vm > mx) { vx *= mx / vm; vz *= mx / vm; } if (sp === 0 && vm < .2) vx = vz = 0;
        const k = 1 - Math.exp(-dt * 5); a.vx += (vx - a.vx) * k; a.vz += (vz - a.vz) * k; let v = Math.hypot(a.vx, a.vz); if (v < .06) { v = 0; if (sp === 0) a.vx = a.vz = 0; } a.v = v; a.x += a.vx * dt; a.z += a.vz * dt; if (a.plat && !a.ghost && !a.car) { if (this.life.on(a)) { a.ox = a.x; a.oz = a.z; } else if (a.ox !== undefined) { a.x = a.ox; a.z = a.oz; } } else if (D < 150 && !a.ghost && v && (a.hot > 0 || (this.fr + a.i) % (D < 80 ? 4 : 12) === 0)) this.wall(a, D); if (!a.lead && a.st === 'walk') { along(a.e, a.dir, a.s, q); a.s += Math.max(sp > 0 ? .15 : 0, a.vx * q[3] + a.vz * q[4]) * dt; }
        const th = v > .25 ? Math.atan2(a.vx, a.vz) : a.lead && a.lead.v < .1 ? Math.atan2(a.lead.x - a.x, a.lead.z - a.z) : a.held ? Math.atan2(a.hx, a.hz) : a.h; let dh = ((th - a.h + Math.PI) % PI2 + PI2) % PI2 - Math.PI; a.h += dh * (1 - Math.exp(-dt * 6));
        A.clip(a, v > .22 ? (a.jog ? (v > 1.7 ? 'run' : 'walk') : a.gait) : v < .12 ? a.rest : a.cn);
      }
      let y = a.fy !== undefined ? a.fy : a.e.deck ? level(a.e, a.dir, a.s, this.ctx) : ground?.surfaceY ? ground.surfaceY(a.x, a.z) : this.ctx.heightAt(a.x, a.z) + (a.e.k === 1 ? .02 : .15); if (a.fy !== undefined) y = a.fy; else if (!a.e.deck) { const f = this.floor(a.x, a.z, y); if (f !== null && f > y) y = f; } else if (D < 160) { y = this.support(a.x, a.z, y) ?? y; } a.y = Number.isFinite(a.y) ? a.y + (y - a.y) * (1 - Math.exp(-dt * 14)) : y;
      A.draw(a, dt);
    }
  }
}
