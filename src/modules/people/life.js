// What people do besides walking: go into shops and come out with something, look at windows, wait at stops and on platforms, get off and on streetcars, buses and trains.
// Somebody on an errand has st 'go': a.path = [[x, z], ...] with a.then = what happens at the end. a.ghost: passing through a doorway, nobody pushes them aside.
import { SHOPS } from '../shops/list.js';
import { along } from './graph.js';
const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v, ss = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); }, PI2 = Math.PI * 2, q5 = [0, 0, 0, 0, 0];
// visits per minute and shop at a busy hour
const RATE = { cafe: 1.1, fastfood: 1.1, grocery: 1.1, convenience: .9, clothing: .7, restaurant: .5, pharmacy: .9, bakery: .8, bank: .35, bar: .4, bigbox: 1.2, gift: .4, books: .5, electronics: .4, cannabis: .4 };
const inside = (x, z, p) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const a = p[i], b = p[j]; if ((a[1] > z) !== (b[1] > z) && x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
/** nearest point of a ring's edge: [distance, x, z] */
const rim = (x, z, p, o) => { o[0] = 1e9; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const ax = p[j][0], az = p[j][1], ux = p[i][0] - ax, uz = p[i][1] - az, t = clamp(((x - ax) * ux + (z - az) * uz) / (ux * ux + uz * uz || 1)), X = ax + ux * t, Z = az + uz * t, d = Math.hypot(X - x, Z - z); if (d < o[0]) { o[0] = d; o[1] = X; o[2] = Z; } } return o; }, r3 = [0, 0, 0];
export class Life {
  constructor(sim) {
    this.S = sim; this.ctx = sim.ctx; this.r = sim.r; this.doors = new Map(); this.shops = []; this.T = []; this.out = [0, 0, 0]; this.t = 0; this.tList = this.tShop = this.tStop = this.tPlat = 0; this.at = [1e9, 0]; this.todo = [];
    this.stats = { in: 0, out: 0, window: 0, on: 0, off: 0, left: 0 }; this.skip = SHOPS.map(s => [s.x, s.z]);
    this.ctx.events.on('transit:doors', (e) => { if (e.open) this.open(e.vehicle); });
    this.ctx.services.when('roads').then((R) => R.addObstacles?.((add) => this.obstacles(add)));
  }
  reset() { for (const T of this.T) T.dead = true; this.T.length = 0; this.at[0] = 1e9; }
  // ---------------------------------------------------------------- doors of shops: the storefronts service says where in its front the door is
  listShops(cx, cz) {
    const F = this.ctx.services.get('storefronts')?.near?.(cx, cz, 62); this.shops.length = 0; if (!F) return; this.at[0] = cx; this.at[1] = cz;
    for (const f of F) {
      const k = Math.round(f.x * 10) + '_' + Math.round(f.z * 10); let d = this.doors.get(k);
      if (!d) {
        const { dx, dw } = f; if (f.shop || this.skip.some(q => Math.hypot(q[0] - f.x, q[1] - f.z) < f.w)) continue;
        d = { ok: false, f, x: f.x + f.nz * dx, z: f.z - f.nx * dx, nx: f.nx, nz: f.nz, dw, dx, t: 0, e: null }; this.doors.set(k, d); d.k = Math.abs(dx) < 50 && !f.patio && f.type !== 'vacant'; if (d.k) this.todo.push(d);
      }
      d.f = f; if (d.k) { this.shops.push(d); if (d.e?.dead || (d.e === null && !d.ok && !this.todo.includes(d))) this.todo.push(d); }
    }
    if (this.doors.size > 900) for (const [k, d] of this.doors) if (Math.hypot(d.x - cx, d.z - cz) > 200) this.doors.delete(k);
  }
  /** nearest walk within r metres that can be reached in a straight line: [edge, s, x, z] */
  reach(x, z, r, any = false) {
    const L = []; for (const e of this.S.act) { if (e.deck || e.dead || (!any && e.k === 1) || Math.hypot(e.mx - x, e.mz - z) > e.L / 2 + r + 1) continue; let bd = 1e9, bs = 0, bx = 0, bz = 0; for (let i = 0; i < e.n - 1; i++) { const p = e.p, k = i * 3, ux = p[k + 3] - p[k], uz = p[k + 4] - p[k + 1], t = clamp(((x - p[k]) * ux + (z - p[k + 1]) * uz) / (ux * ux + uz * uz || 1)), X = p[k] + ux * t, Z = p[k + 1] + uz * t, d = Math.hypot(X - x, Z - z); if (d < bd) { bd = d; bs = e.s[i] + (e.s[i + 1] - e.s[i]) * t; bx = X; bz = Z; } } if (bd < r) L.push([bd, e, bs, bx, bz]); }
    L.sort((a, b) => a[0] - b[0]); for (const [d, e, s, X, Z] of L.slice(0, 6)) if (this.clear(x, z, X, Z, d)) return [e, s, X, Z]; return null;
  }
  clear(x0, z0, x1, z1, d = Math.hypot(x1 - x0, z1 - z0)) { const n = Math.ceil(d / .6), S = this.S; for (let i = 0; i <= n; i++) { const t = i / (n || 1), x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t; if (d * (1 - t) > 1.2 ? !S.standable(x, z) : S.solid(x, z, this.ctx.heightAt(x, z))) return false; } return true; }
  attach(d) { const fx = d.x + d.nx * 1.15, fz = d.z + d.nz * 1.15; d.ok = false; d.e = null; if (!this.S.act.length || this.S.F.left) return; d.e = undefined; if (!this.S.standable(fx, fz)) return; const h = this.reach(fx, fz, 9); if (!h) return; [d.e, d.s, d.ex, d.ez] = h; d.ok = true; }
  // ---------------------------------------------------------------- errands
  send(a, path, then, o) { a.st = 'go'; a.path = path; a.pi = 0; a.then = then; a.tgo = 0; a.ghost = false; a.held = false; a.next = null; a.hold = null; a.face = undefined; a.goWant = a.look.old ? .95 : 1.15 + (a.i % 7) * .04; if (o) Object.assign(a, o); if (a.then !== 'in' && a.then !== 'aboard') a.life = 1e9; }
  stand(a, life, face, base) { a.st = 'stand'; a.path = null; a.ghost = false; a.vx = a.vz = a.v = 0; a.life = life; a.face = face; a.base = base || a.rest; this.S.api.clip(a, a.base); }
  /** back into the stream of walkers */
  join(a, e, s, dir) { a.st = 'walk'; a.path = null; a.ghost = false; a.held = false; a.door = null; a.stop = null; a.e = e; a.s = dir > 0 ? s : e.L - s; a.dir = dir; a.next = null; a.go = undefined; a.lf = .15 + .8 * this.r(); a.want = (a.look.old ? .95 : 1.22) + this.r() * .32; a.life = 1e9; }
  leave(a) { a.stop = null; const h = this.reach(a.x, a.z, 12) || (this.stats.far = (this.stats.far || 0) + 1, this.reach(a.x, a.z, 60, true)); if (h) this.send(a, [[h[2], h[3]]], 'join', { je: h[0], js: h[1] }); else this.stand(a, 4, undefined); }
  free(a, any) { return a.st === 'walk' && !a.lead && !a.pal && !a.jog && !a.dead && (any || a.e.k !== 1) && a.dist < 75; }
  /** a walker on edge e who is about to pass s */
  passer(e, s, near, far, any) { let b = null, bd = far; for (const a of this.S.list) { if (a.e !== e || !this.free(a, any)) continue; const d = (a.dir > 0 ? s : e.L - s) - a.s; if (d > near && d < bd) { bd = d; b = a; } } return b; }
  /** opacity and depth of somebody in a shop door */
  doorFx(a, d) {
    const o = (a.x - d.x) * d.nx + (a.z - d.z) * d.nz, C = this.ctx.camera.position, cx = C.x - d.x, cz = C.z - d.z, c = (cx * d.nx + cz * d.nz) / (Math.hypot(cx, cz) || 1); let f, b = 0; if (c > .5) { f = ss(-.8, -.25, o); b = clamp((.5 - o) / c, 0, 2.4); } else f = ss(-.12, .3, o); this.S.api.fx(a, f, b);
  }
  /** one step of somebody on an errand -> [dx, dz, speed], or null when they are gone for good */
  steer(a, dt) {
    const O = this.out; a.tgo += dt; if (a.door && a.ghost) this.doorFx(a, a.door); if (a.car) this.aboardFx(a);
    let w = a.path[a.pi]; if (!w) return this.end(a) ? this.idle(a) : null; let dx = w[0] - a.x, dz = w[1] - a.z, m = Math.hypot(dx, dz); const last = a.pi === a.path.length - 1;
    if (m < (w[2] || (last ? .3 : .45)) || (a.ghost && m < .5 && dx * a.vx + dz * a.vz < 0)) { a.pi++; if (w[3]) { a.ghost = w[3] === 1; if (w[3] === 2) { this.S.api.fx(a, 1, 0); if (a.door) a.door = null; } } w = a.path[a.pi]; if (!w) return this.end(a) ? this.idle(a) : null; dx = w[0] - a.x; dz = w[1] - a.z; m = Math.hypot(dx, dz); }
    if (a.hold && a.hold(a)) { a.held = true; a.hx = dx; a.hz = dz; O[0] = O[1] = O[2] = 0; return O; } a.held = false;
    if (a.tgo > 45 && !a.ghost) { if (a.plat) { this.stand(a, 20); return this.idle(a); } if (a.q) this.unqueue(a); a.car = null; this.leave(a); if (!a.path) return this.idle(a); }
    O[0] = dx; O[1] = dz; O[2] = a.pi === a.path.length - 1 && !a.ghost ? Math.min(a.goWant, .35 + m * .9) : a.goWant * (a.ghost ? .85 : 1); if (!a.ghost && !a.plat && this.tr) this.skirt(a, O); return O;
  }
  /** walk along the side of a streetcar or bus, not through it */
  skirt(a, O) { for (const t of this.tr) { const dx = a.x - t[0], dz = a.z - t[1]; if (Math.abs(dx) + Math.abs(dz) > 20) continue; const f = dx * t[2] + dz * t[3], l = dz * t[2] - dx * t[3]; if (Math.abs(l) > 1.7 || Math.abs(f) > t[4] + .3) continue; const s = l < 0 ? -1 : 1, m = Math.hypot(O[0], O[1]) || 1, F = (O[0] * t[2] + O[1] * t[3]) / m, l2 = Math.max((O[1] * t[2] - O[0] * t[3]) / m * s, (1.7 - Math.abs(l)) * 2) * s; O[0] = F * t[2] - l2 * t[3]; O[1] = F * t[3] + l2 * t[2]; O[2] = Math.max(O[2], .7); return; } }
  idle(a) { const O = this.out; O[0] = O[1] = O[2] = 0; return O; }
  end(a) {
    const r = this.r; switch (a.then) {
      case 'in': case 'aboard': this.stats[a.then === 'in' ? 'in' : 'on']++; if (a.q) this.unqueue(a); return false;
      case 'join': if (!a.je || a.je.dead) { this.stand(a, 2); return true; } this.join(a, a.je, a.js, a.jd || (r() < .5 ? 1 : -1)); a.jd = 0; return true;
      case 'look': this.stand(a, 6 + r() * 14, a.fc, a.rest); a.after = 'leave'; return true;
      case 'wait': this.stand(a, 60 + r() * 120, a.fc, a.rest); return true;
      case 'queue': a.held = true; a.hx = a.q.x - a.x; a.hz = a.q.z - a.z; a.path = [[a.x, a.z]]; a.pi = 1; a.ready = true; { const s = a.slot; if (Math.hypot(s[0] - a.x, s[1] - a.z) > .5) { a.path = [s]; a.pi = 0; } } return true;
      case 'off': a.car = null; this.S.api.fx(a, 1, 0); if (a.plat) this.along(a); else { this.stats.left++; this.leave(a); } return true;
      case 'more': this.along(a); return true;
      case 'end': if (a.dist > 40 || !this.S.api.visible(a.x, a.y + 1, a.z)) return false; this.stand(a, 3, undefined); return true;
      default: this.stand(a, 5); return true;
    }
  }
  /** standing people whose time is up; called for st 'stand' */
  still(a, dt) { if (a.after && a.life < 0) { const n = a.after; a.after = null; if (n === 'leave') this.leave(a); else if (n === 'along') this.along(a); } }
  // ---------------------------------------------------------------- shops
  shopTick(dt) {
    const S = this.S, r = this.r, h = this.ctx.env.time, w = S.W; if (!w || !this.shops.length) return; const busy = clamp(.25 + .75 * Math.max(w[0], w[1] * .6, w[2] * .8)) * Math.min(1, S.api.limit / 140);
    let go = 0; for (const a of S.list) if (a.st === 'go' && a.door) go++; if (go > 12) return;
    for (const d of this.shops) {
      if (!d.ok || this.t < d.t) continue; const f = d.f, open = (h > f.open && h < f.close) || h + 24 < f.close; if (!open) continue; if (!d.due) { d.due = r() < .4 ? 'out' : 'in'; d.t = this.t + r() * 40 / (RATE[f.type] || .3); continue; }
      if (d.e.dead || d.e.lost) { d.ok = false; d.e = null; continue; } if (S.busy(d.x + d.nx * .6, d.z + d.nz * .6, .8)) { d.t = this.t + 1.5; continue; }
      let ok = false; if (d.due === 'out') ok = this.comeOut(d); else { const a = this.passer(d.e, d.s, .6, 16); if (a) { ok = true; if (d.due === 'in') this.goIn(a, d); else this.look(a, d, d.due === 'wait'); } }
      if (ok) { const q = r(); d.due = q < .44 ? 'in' : q < .88 ? 'out' : q < .95 ? 'look' : 'wait'; d.t = this.t + (.35 + r() * 1.3) * 30 / ((RATE[f.type] || .3) * busy); if (++go > 12) return; } else d.t = this.t + .8 + r();
    }
  }
  goIn(a, d) { this.send(a, [[d.x + d.nx * 1.25, d.z + d.nz * 1.25, .45, 1], [d.x, d.z, .3], [d.x - d.nx * .85, d.z - d.nz * .85, .2]], 'in', { door: d }); }
  comeOut(d) {
    const a = this.S.make('casual', d.f.type); if (!a) return false; a.x = d.x - d.nx * .8; a.z = d.z - d.nz * .8; a.y = NaN; a.h = Math.atan2(d.nx, d.nz); a.vx = d.nx * .5; a.vz = d.nz * .5; a.v = .5; a.e = d.e; a.dir = 1; a.s = d.s; a.dist = Math.hypot(a.x - this.ctx.camera.position.x, a.z - this.ctx.camera.position.z); this.S.api.clip(a, a.gait, true);
    this.send(a, [[d.x, d.z, .3], [d.x + d.nx * 1.0, d.z + d.nz * 1.0, .4, 2], [d.ex, d.ez, 1.1]], 'join', { door: d, je: d.e, js: d.s, ghost: true }); this.doorFx(a, d); this.S.settle(a); this.stats.out++; return true;
  }
  look(a, d, wait) {
    const f = d.f, r = this.r, sd = d.dx > 0 ? -1 : d.dx < 0 ? 1 : r() < .5 ? -1 : 1, u = wait ? d.dx + sd * (d.dw / 2 + .5) : clamp(d.dx + sd * (d.dw / 2 + .7 + r() * f.w * .3), -f.w / 2 + .5, f.w / 2 - .5), o = wait ? .45 : .8, x = f.x + f.nz * u + f.nx * o, z = f.z - f.nx * u + f.nz * o; if (Math.abs(u - d.dx) < d.dw / 2 + .25 || !this.S.standable(x, z)) return this.goIn(a, d);
    this.stats.window++; this.send(a, [[x, z]], 'look', { fc: Math.atan2(f.nx, f.nz) + (wait ? (r() - .5) * .8 : Math.PI + (r() - .5) * .5) });
  }
  // ---------------------------------------------------------------- stops
  /** places to stand at a stop, found once: on the first ground beside the track that is not road (sidewalk or island), along the length of the vehicle */
  places(p) {
    if (p.spots) return p.spots; const L = [], [rt, i] = p.serve[0], e = rt.ev[i], leg = rt.legs[e.leg], T = Math.min(24, rt.type?.length || 12), o = {}, r = this.r; if (!this.S.act.length) return L; p.spots = L;
    for (let k = 0; k < 60 && L.length < 10; k++) { const u = k < 20 ? 1 + r() * 9 : r() * T; leg.at(Math.max(0, e.s - u), o); const nx = -o.dz, nz = o.dx; let d = 1.7; while (d < 11 && !this.S.standable(o.x + nx * d, o.z + nz * d)) d += .35; if (d >= 11) continue; d += .25 + r() * r() * 2; const x = o.x + nx * d, z = o.z + nz * d; if (this.S.standable(x, z) && !L.some(q => Math.hypot(q[0] - x, q[1] - z) < .85)) L.push([x, z, Math.atan2(-nx, -nz)]); } return L;
  }
  waiting(p) { let n = 0; for (const a of this.S.list) if (a.stop === p) n++; return n; }
  /** first: the viewer has just arrived, so people may appear anywhere; otherwise only out of sight, the rest come walking */
  stopTick(first) {
    const S = this.S, r = this.r, C = this.ctx.camera.position, w = S.W, hot = w ? clamp(Math.max(w[0], w[1], w[2])) : 0; if (!w) return; let fresh = 0; for (const p of this.ctx.services.get('transit')?.stops || []) {
      if ((p.mode !== 'streetcar' && p.mode !== 'bus') || p.f === 2) continue; const D = Math.hypot(p.x - C.x, p.z - C.z); if (D > Math.min(S.api.R, 95) || (!first && r() < .4)) continue; if (!p.spots && fresh++) continue; const L = this.places(p); if (!L.length) continue; let n = this.waiting(p); const want = Math.min(L.length, Math.round((p.mode === 'bus' ? 4 : 6.5) * hot * Math.min(1, S.api.limit / 120) + .6)); if (n >= want) continue;
      for (const q of L) { if (n >= want || S.list.length >= S.api.cap - 6) break; if (S.busy(q[0], q[1], .7) || (!first && (D < 25 || S.api.visible(q[0], C.y - .6, q[1])))) continue; if (r() < .15) continue; const a = S.make((this.ctx.env.rain || 0) > .15 ? 'rain' : r() < .3 ? 'biz' : 'casual'); if (!a) return; a.e = S.NOWHERE; a.dir = 1; a.s = 0; a.x = q[0]; a.z = q[1]; a.y = NaN; a.h = q[2] + (r() - .5) * .9; a.dist = D; a.stop = p; this.stand(a, 90 + r() * 200); S.api.clip(a, a.rest, true); S.settle(a); n++; }
      if (n >= want || first || D > 60) continue; if (!p.link || p.link[0].dead || p.link[0].lost) p.link = this.reach(L[0][0], L[0][1], 12) || this.reach(L[0][0], L[0][1], 45, true); if (!p.link) continue; const a = this.passer(p.link[0], p.link[1], .3, 22, true); if (!a) continue; const s = L.find(q => !S.busy(q[0], q[1], .7)); if (s) this.send(a, p.link[0].k === 1 ? [[p.link[2], p.link[3], .8], [s[0], s[1]]] : [[s[0], s[1]]], 'wait', { stop: p, fc: s[2] + (r() - .5) * .9 });
    }
  }
  // ---------------------------------------------------------------- platforms: people standing on every platform near the viewer
  platTick() {
    const ST = this.ctx.services.get('transit')?.stations, C = this.ctx.camera.position, S = this.S, r = this.r; this.plats = null; if (!ST) return;
    for (const L of ST.rings.values()) for (const R of L) {
      const bb = R.bb || (R.bb = [Math.min(...R.poly.map(q => q[0])), Math.min(...R.poly.map(q => q[1])), Math.max(...R.poly.map(q => q[0])), Math.max(...R.poly.map(q => q[1]))]); if (C.x < bb[0] - 60 || C.x > bb[2] + 60 || C.z < bb[1] - 60 || C.z > bb[3] + 60 || Math.abs(C.y - R.y) > 14) continue;
      let n = 0; for (const a of S.list) if (a.plat === R) n++; const hot = S.W ? clamp(Math.max(S.W[0], S.W[1])) : .5, want = Math.min(16, S.api.limit * .16) * (.35 + .65 * hot); for (let k = 0; k < 5 && n < want; k++) {
        const t = r() * PI2, d = 6 + r() * 60, x = C.x + Math.sin(t) * d, z = C.z + Math.cos(t) * d; if (!inside(x, z, R.poly) || rim(x, z, R.poly, r3)[0] < .75 || S.busy(x, z, 1) || S.solid(x, z, R.y)) continue; if (S.warm <= 0 && this.plat0 === R && d < 45 && S.api.visible(x, R.y + 1, z)) continue; const a = S.make(r() < .4 ? 'biz' : 'casual', null, true); if (!a) return; n++;
        a.e = S.NOWHERE; a.dir = 1; a.s = 0; a.x = x; a.z = z; a.y = R.y; a.fy = R.y; a.plat = R; rim(x, z, R.poly, r3); a.h = Math.atan2(r3[1] - x, r3[2] - z) + (r() - .5) * 1.4; a.vx = a.vz = a.v = 0; a.dist = d; this.stand(a, 80 + r() * 200, a.h); S.api.clip(a, a.rest, true); S.settle(a); if (r() < .15) { a.life = r() * 9; a.after = 'along'; } }
      if (n >= want * .7) this.plat0 = R;
    }
  }
  /** is somebody on a platform still on it? */
  on(a) { return inside(a.x, a.z, a.plat.poly); }
  /** walk along the platform and out of sight */
  along(a) {
    const R = a.plat, r = this.r; a.e = this.S.NOWHERE; let cx = 0, cz = 0; if (!R.ax) { let b = 0; for (const p of R.poly) for (const q of R.poly) { const d = Math.hypot(p[0] - q[0], p[1] - q[1]); if (d > b) { b = d; R.ax = [(p[0] - q[0]) / d, (p[1] - q[1]) / d]; } } } if (!a.pd) a.pd = r() < .5 ? 1 : -1; cx = R.ax[0] * a.pd; cz = R.ax[1] * a.pd;
    for (let k = 0; k < 14; k++) { const d = 26 - k * 1.6, x = a.x + cx * d + cz * (r() - .5) * 3, z = a.z + cz * d - cx * (r() - .5) * 3; if (inside(x, z, R.poly) && rim(x, z, R.poly, r3)[0] > .7 && this.lane(a.x, a.z, x, z, R)) return this.send(a, [[x, z, .6]], d > 14 ? 'more' : 'end'); } a.pd = -a.pd; this.stand(a, 6 + r() * 20, undefined); a.after = 'along';
  }
  lane(x0, z0, x1, z1, R) { for (let i = 1; i < 12; i++) { const x = x0 + (x1 - x0) * i / 12, z = z0 + (z1 - z0) * i / 12; if (!inside(x, z, R.poly) || this.S.solid(x, z, R.y)) return false; } return true; }
  // ---------------------------------------------------------------- vehicles
  /** doors of a vehicle at a stop have begun to open */
  open(v) {
    const Tr = this.ctx.services.get('transit'), C = this.ctx.camera.position, S = this.S, r = this.r; if (!Tr?.doorsOf || !S.act.length || this.T.length > 4 || Math.hypot(v.x - C.x, v.z - C.z) > 80 + (v.type.length || 0) || v === Tr.riding) return;
    const rail = !['streetcar', 'bus'].includes(v.mode), ev = v.route.ev[v.i], stop = ev?.stop, D = [], w = S.W, hot = w ? clamp(Math.max(w[0], w[1], w[2] * .7)) : .4;
    for (const d of Tr.doorsOf(v)) {
      const dist = Math.hypot(d.x - C.x, d.z - C.z); if (dist > 80 || Math.abs(d.y - C.y) > 16) continue; d.land = 0; if (rail) { const R = Tr.stations.at(d.x + d.nx * 1.2, d.z + d.nz * 1.2, .6); if (!R || Math.abs(R.y - d.y) > 2) { if (v.mode !== 'lrt') continue; } else { let o = .1; while (o < 1.2 && !inside(d.x + d.nx * o, d.z + d.nz * o, R.poly)) o += .1; d.R = R; d.o0 = o; d.land = 1.1; } }
      if (!d.R) { for (let o = .8; o < 9; o += .4) { const x = d.x + d.nx * o, z = d.z + d.nz * o; if (S.solid(x, z, this.ctx.heightAt(x, z))) break; if (S.standable(x, z)) { d.land = o + .25; break; } } if (!d.land) continue; }
      d.out = Math.min(4, Math.floor((v.mode === 'streetcar' || v.mode === 'bus' ? 1.7 : 2.6) * hot * r() * 1.6 + .35)); if (S.list.length > S.api.limit * 1.06) d.out = Math.min(d.out, 1); d.q = []; d.next = 0; d.dist = dist; D.push(d);
    }
    if (!D.length) return; D.sort((a, b) => a.dist - b.dist); D.splice(10); const T = { v, D, stop, rail, t: 0, held: 0, wide: !rail && D[0].land > 2.2, i: v.i, in: 0 }; this.T.push(T);
    for (const a of S.list) {
      if (a.st !== 'stand' && !(a.st === 'go' && a.then === 'wait')) continue; if (rail ? !a.plat || a.after : a.stop !== stop) continue; if (r() < (rail ? .25 : (stop?.routes.length || 1) > 1 ? .35 : .08)) continue; let b = null, bd = rail ? 26 : 34; for (const d of D) { if (rail && d.R !== a.plat) continue; const m = Math.hypot(d.x - a.x, d.z - a.z) + d.q.length * 2.2; if (m < bd) { bd = m; b = d; } } if (!b || b.q.length > 5) continue; b.q.push(a); a.T = T; this.slot(a, b, true);
    }
  }
  /** where the k-th person waits beside a door: both sides of it, so that people can get off */
  slot(a, d, first) {
    if (first) { let n = 0; for (const b of d.q) if (b !== a) n += b.sd; a.sd = n > 0 ? -1 : n < 0 ? 1 : this.r() < .5 ? 1 : -1; } let k = 0; for (const b of d.q) { if (b === a) break; if (b.sd === a.sd) k++; } const s = a.sd, u = s * (d.w / 2 + .42), o = (d.o0 ?? .25) + .4 + .66 * k, p = [d.x + d.nx * o + d.nz * u, d.z + d.nz * o - d.nx * u, .38]; if (d.R && !inside(p[0], p[1], d.R.poly)) { p[0] = d.x + d.nx * (o + .5 + k * .3); p[1] = d.z + d.nz * (o + .5 + k * .3); } a.slot = p; a.ready = false; const path = []; if (first && a.T.wide) { const L = d.land + .1; path.push([d.x + d.nx * L + d.nz * u, d.z + d.nz * L - d.nx * u, .8]); } path.push(p); this.send(a, path, 'queue', { q: d, stop: null, T: a.T, back: a.back || [a.x, a.z, a.stop], hold: a.T.wide ? (b) => b.pi === path.length - 1 && !b.street && !this.lane2(b, d) : null });
  }
  /** nobody drives past between the kerb and the door */
  lane2(a, d) { if ((a.tl2 = (a.tl2 || 0) - 1) > 0) return a.ok2; a.tl2 = 12; const R = this.ctx.services.get('roads'), m = d.land / 2; let ok = true; for (const c of R?.vehiclesNear?.(d.x + d.nx * m, d.z + d.nz * m, 14) || []) { const x = c.x - a.x, z = c.z - a.z, l = (c.len || 4.6) / 2 + 1, dx = c.dx || 0, dz = c.dz || 0, f = -(x * dx + z * dz), s = Math.abs(x * dz - z * dx); if (s < d.land + 1 && Math.abs(f) < l || (s < d.land + 1 && f > 0 && f < l + c.v * 2.2 && c.v > .6)) ok = false; } if (ok) a.street = true; return a.ok2 = ok; }
  unqueue(a) { const d = a.q, i = d.q.indexOf(a); if (i >= 0) d.q.splice(i, 1); a.q = null; }
  aboardFx(a) { const d = a.car, o = (a.x - d.x) * d.nx + (a.z - d.z) * d.nz; if (a.then === 'aboard') { a.fy = o < .28 ? d.y : a.plat ? a.plat.y : undefined; const e = a.path.at(-1), m = Math.hypot(e[0] - a.x, e[1] - a.z); this.S.api.fx(a, a.pi >= a.path.length - 1 ? ss(.15, .95, m) : 1, 0); } else { a.fy = o < .28 ? d.y : a.plat ? a.plat.y : undefined; this.S.api.fx(a, clamp(a.tgo * 2.2), 0); } }
  vehicles(dt) {
    const S = this.S, r = this.r, P = this.ctx.services.get('player'), pp = P?.mode === 'walk' ? P.position : null;
    for (let i = this.T.length - 1; i >= 0; i--) {
      const T = this.T[i], v = T.v; T.t += dt; if (!v.near || v.dwell < 0 || v.i !== T.i || v.doors < .12 && T.t > 3) { T.dead = true; this.T.splice(i, 1); for (const d of T.D) { d.shut = true; for (const a of d.q.slice()) { this.unqueue(a); const b = a.back; a.back = null; a.T = null; if (a.then === 'aboard') { a.life = -1; continue; } this.send(a, a.street ? [[d.x + d.nx * (d.land + .3), d.z + d.nz * (d.land + .3), .7], [b[0], b[1]]] : [[b[0], b[1]]], 'wait', { stop: b[2], fc: Math.atan2(d.x - b[0], d.z - b[1]) }); } } for (const a of S.list) if (a.car && T.D.includes(a.car)) { const d = a.car, o = (a.x - d.x) * d.nx + (a.z - d.z) * d.nz; if (o < .1) { a.gone = true; } } continue; }
      let pend = false; for (const d of T.D) {
        const on = v.doors > .85 && v.left > (T.rail ? 4 : 2.6); if (d.out > 0 || d.q.length) pend = true; if (!on || T.t < d.next) continue; if (pp && Math.hypot(pp.x - d.x, pp.z - d.z) < 1.1) continue;
        if (d.out > 0) { const a = S.make(r() < .4 ? 'biz' : 'casual', null, T.rail); d.out--; if (!a) continue; const s = (d.side = -(d.side || 1)), u = (r() - .5) * .3; a.x = d.x - d.nx * .75 + d.nz * u; a.z = d.z - d.nz * .75 - d.nx * u; a.fy = a.y = d.y; a.h = Math.atan2(d.nx, d.nz); a.vx = d.nx * .4; a.vz = d.nz * .4; a.v = .4; a.e = S.NOWHERE; a.dir = 1; a.s = 0; a.dist = d.dist; a.car = d; a.plat = d.R || null; S.api.clip(a, a.gait, true); const L = d.land + (d.R ? .9 : .5); this.send(a, [[d.x + d.nx * .5, d.z + d.nz * .5, .4], [d.x + d.nx * L + d.nz * u * 3, d.z + d.nz * L - d.nx * u * 3, .6, 2]], 'off', { ghost: true, street: T.wide }); this.aboardFx(a); S.settle(a); this.stats.off++; d.next = T.t + .95 + r() * .7; continue; }
        const a = d.q.find(b => b.then === 'queue' && (b.ready || Math.hypot(b.slot[0] - b.x, b.slot[1] - b.z) < .8) && Math.hypot(b.x - d.x, b.z - d.z) < 2.6); if (!a || S.list.some(b => b.car === d && b !== a && (b.x - d.x) * d.nx + (b.z - d.z) * d.nz > (b.then === 'off' ? -1 : -.35) && (b.then !== 'off' || Math.hypot(b.x - d.x, b.z - d.z) < 1.3))) continue;
        const s = a.sd; this.send(a, [[d.x + d.nx * .55, d.z + d.nz * .55, .35, 1], [d.x - d.nx * .8, d.z - d.nz * .8, .3], [d.x - d.nx * .95 + d.nz * s * 1.5, d.z - d.nz * .95 - d.nx * s * 1.5, .25]], 'aboard', { car: d }); a.back = null; T.in++; d.q.splice(d.q.indexOf(a), 1); a.q = null; d.next = T.t + .7 + r() * .4; d.q.forEach(b => { if (b.then === 'queue' && (!T.wide || b.street)) { this.slot(b, d, false); b.street = T.wide; } });
      }
      if (!pend) for (const a of S.list) if (a.car && T.D.includes(a.car)) { pend = true; break; }
      if (pend && !T.rail && T.held < 14 && v.left < 4 && v.dwell >= 0 && v.doors > .5) { T.held += 4 - v.left; v.left = 4; }
    }
  }
  /** cars stop for the people between a streetcar and the kerb (that they wait behind its open doors is the traffic module's rule) */
  obstacles(add) { for (const a of this.S.list) if (a.street && a.st === 'go' && a.dist < 150) add(a.x, a.z, .4, a.vx, a.vz); }
  /** streetcars and buses that somebody on a crossing could walk into: [x, z, fx, fz, half length, speed] each */
  trams(C) { const L = this.tr ||= [], V = this.ctx.services.get('transit')?.near; let n = 0; if (V) for (const v of V) { if ((v.mode !== 'streetcar' && v.mode !== 'bus') || Math.abs(v.x - C.x) > 110 || Math.abs(v.z - C.z) > 110) continue; for (const q of v.sec) { const e = q.m.elements, o = L[n] || (L[n] = [0, 0, 0, 0, 0, 0]); n++; o[0] = q.x; o[1] = q.z; o[2] = -e[8]; o[3] = -e[10]; o[4] = q.L / 2; o[5] = v.v; } } L.length = n; return L; }
  /** somebody at x,z going (ux,uz): 1 = the next steps would end in or right in front of one of them, wait; 2 = on its rails already, hurry; 0 = go on */
  blocked(L, x, z, ux, uz) { for (const t of L) { const dx = x - t[0], dz = z - t[1]; if (Math.abs(dx) + Math.abs(dz) > 60) continue; const f = dx * t[2] + dz * t[3], l = dz * t[2] - dx * t[3], vl = uz * t[2] - ux * t[3], vf = ux * t[2] + uz * t[3]; if (Math.abs(l) < 1.75 && f > -t[4] && f < t[4] + 4 + t[5] * 4) { if (Math.abs(l) < 1.3 || l * vl > 0) return 2; } for (const k of [.7, 1.6]) { const F = f + vf * k, l2 = Math.abs(l + vl * k); if (l2 < 1.6 && Math.abs(l) > 1.3 && F > -t[4] - .4 && F < t[4] + 1.5 + t[5] * 3.5) return 1; } } return 0; }
  // ---------------------------------------------------------------- each frame
  update(dt) {
    this.t += dt; if (this.S.warm > 0) this.stopTick(true); const C = this.ctx.camera.position; if (this.todo.length) { this.attach(this.todo.pop()); }
    if ((this.tList -= dt) < 0 || Math.hypot(C.x - this.at[0], C.z - this.at[1]) > 14) { this.tList = 6; this.listShops(C.x, C.z); }
    if ((this.tShop -= dt) < 0) { this.tShop = .4; this.shopTick(.4); } if ((this.tStop -= dt) < 0) { this.tStop = 1.3; this.stopTick(false); } if ((this.tPlat -= dt) < 0) { this.tPlat = .6; this.platTick(); } if (this.T.length) this.vehicles(dt);
  }
}
