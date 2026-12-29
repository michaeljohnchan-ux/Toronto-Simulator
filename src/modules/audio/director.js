// Decides what makes noise around the listener: traffic, streetcars, birds, bells, sirens, crossings, buskers, aircraft, thunder.
import { llToLocal } from '../../core/util.js';
import { footfall } from './beds.js';
const rnd = (a = 1, b) => b === undefined ? Math.random() * a : a + Math.random() * (b - a), pick = (a) => a[Math.floor(Math.random() * a.length)], clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v, lg = (x) => 10 * Math.log10(Math.max(x, 1e-9)), hyp = Math.hypot;
const TILT = 17 * Math.PI / 180, NX = -Math.sin(TILT), NZ = -Math.cos(TILT), EX = Math.cos(TILT), EZ = -Math.sin(TILT);   // street-grid north and east
const HALL = llToLocal(-79.38185, 43.65247), JAMES = llToLocal(-79.37405, 43.65035), FERRY = [920, 250], YDS = [519, -1516], DOME = [-172, 134], SCALE = [1, 9 / 8, 5 / 4, 4 / 3, 3 / 2, 5 / 3, 15 / 8, 2, 9 / 4, 5 / 2, 8 / 3, 3];
const MARINAS = [[-347, 591], [-1306, 1032], [3776, 988], [1042, 1486]], BIG = { boxtruck: 1, garbage: 1, fire: 1, bus: 1, truck: 1 };
const kindOf = (v) => { const k = String(v.kind || v.type || v.mode || '').toLowerCase(); return /subway|metro/.test(k) ? 'subway' : /^go|train|rail|via|^up|freight/.test(k) ? 'train' : /ferry|boat/.test(k) ? 'ferry' : /bus/.test(k) ? 'bus' : 'tram'; };

export class Director {
  constructor(eng, ctx, field) {
    this.e = eng; this.c = ctx; this.f = field; this.t = 0; this.next = {}; this.cars = Array.from({ length: 14 }, () => ({ v: null, tyre: null, eng: null, sp: 0 })); this.trans = new Map(); this.movers = []; this.fixed = {}; this.queue = []; this.thunderSeen = -1e9; this.row = 0; this.hourSeen = null; this.aps = []; this.apsT = 0; this.busy = [];
    ctx.events.on('thunder', (d) => this.thunder(d || {})); ctx.events.on('lightning', (d) => { this.thunderSeen = this.t; eng.bank.load((d?.distance ?? 0) < 1100 ? 'thunder_near' : 'thunder_mid'); });
    // transit announces its own doors and gong; flags are only read for fleets that do not
    ctx.events.on('transit:doors', (d) => { this.doorEvents = true; if (this.s) this.door(kindOf(d.vehicle || {}), !!d.open, d); }); ctx.events.on('transit:bell', (d) => { this.bellEvents = true; if (this.s && this.heard('tram', d.y)) eng.play('gong_double', { x: d.x, y: d.y, z: d.z, spl: 84, ref: 7 }); });
  }
  due(k, lo, hi) { const n = this.next[k]; if (n === undefined) { this.next[k] = this.t + rnd(0.15, 1) * lo; return false; } if (this.t < n) return false; this.next[k] = this.t + rnd(lo, hi); return true; }
  /** a random spot around the listener */
  spot(r0, r1, h0, h1) { const a = rnd(6.2832), r = rnd(r0, r1), x = this.s.x + Math.cos(a) * r, z = this.s.z + Math.sin(a) * r; return { x, y: this.s.ground + rnd(h0, h1), z }; }
  later(dt, fn) { this.queue.push([this.t + dt, fn]); }

  update(dt, s) {
    this.t += dt; this.s = s; const Q = this.queue; for (let i = Q.length - 1; i >= 0; i--) if (Q[i][0] <= this.t) { const f = Q[i][1]; Q[i] = Q[Q.length - 1]; Q.pop(); f(); }
    this.traffic(dt); this.transit(dt); this.people(dt); this.boats(dt); this.move(dt); if ((this.k = (this.k || 0) + 1) % 6) return;
    this.nature(); this.city(); this.crossings(); this.clocks();
  }

  // ---- road vehicles near by
  traffic(dt) {
    const T = this.c.services.get('roads'), s = this.s; if ((this.scan = (this.scan || 0) - dt) <= 0) {
      this.scan = 0.25; let L = null; try { L = T?.vehiclesNear?.(s.x, s.z, 95); } catch { } const N = this.busy; N.length = 0; if (L) for (const v of L) { const x = v.x ?? v.position?.x, z = v.z ?? v.position?.z; if (!Number.isFinite(x + z) || v.parked) continue; N.push([hyp(x - s.x, z - s.z), v]); } s.liveTraffic = N.length > 3; N.sort((a, b) => a[0] - b[0]); if (N.length > this.cars.length) N.length = this.cars.length;
      for (const c of this.cars) if (c.v && !N.some(n => n[1] === c.v && c.ref === c.v.ref)) this.dropCar(c); for (const [, v] of N) if (!this.cars.some(c => c.v === v)) { const c = this.cars.find(c => !c.v); if (c) { c.v = v; c.ref = v.ref; c.sp = this.speedOf(v); c.big = !!BIG[v.type || v.kind]; c.px = NaN; c.pit = rnd(0.9, 1.12); c.was = c.sp; } }
    }
    for (const c of this.cars) {
      const v = c.v; if (!v) continue; const x = v.x ?? v.position.x, y = (v.y ?? v.position?.y ?? s.ground) + 0.5, z = v.z ?? v.position.z; let vx = 0, vz = 0; if (c.px === c.px && dt > 0) { vx = (x - c.px) / dt; vz = (z - c.pz) / dt; if (vx * vx + vz * vz > 2500) vx = vz = 0; } c.px = x; c.pz = z; const k = Math.min(1, dt * 8); c.vx = (c.vx || 0) + (vx - (c.vx || 0)) * k; c.vz = (c.vz || 0) + (vz - (c.vz || 0)) * k; const sp = c.sp += (hyp(c.vx, c.vz) - c.sp) * k;
      const wet = s.wet > 0.45 && s.snow < 0.4, tn = wet ? 'tyre_wet' : 'tyre'; if (c.tyre && c.tyre.name !== tn) { c.tyre.remove(); c.tyre = null; } c.tyre ||= this.e.emitter(tn, { spl: c.big ? 72 : 67, ref: 7.5, trim: 0, size: 3 }); c.eng ||= this.e.emitter(c.big ? 'bus_diesel' : 'engine_800', { spl: c.big ? 70 : 51, ref: 7.5, size: 3 });
      const a = c.tyre, b = c.eng; a.x = b.x = x; a.y = b.y = y; a.z = b.z = z; a.vx = b.vx = c.vx; a.vz = b.vz = c.vz; a.gain = sp < 0.8 ? 0 : Math.pow(sp / 13.9, 1.6) * (s.snow > 0.4 ? 0.6 : 1) * (wet ? 1.35 : 1); a.pitch = 0.82 + Math.min(sp, 32) * 0.013;
      const acc = c.acc = (c.acc || 0) + ((sp - c.was) / Math.max(dt, 1e-3) - (c.acc || 0)) * Math.min(1, dt * 3); b.pitch = c.pit * (c.big ? 0.62 + ((sp * 0.09) % 0.55) + clamp(acc / 3) * 0.12 : 0.95 + ((sp * 0.16) % 0.9) + clamp(acc / 3) * 0.3); b.gain = (c.big ? 0.65 : 0.8) * (1 + clamp(acc / 2) * 1.4);
      if (c.big && sp < 0.35 && c.was >= 0.35 && this.t > (c.hiss || 0)) { c.hiss = this.t + 12; this.e.play('air_brake', { x, y, z, spl: 82, ref: 5 }); } c.was = sp;
    }
    // horns: somebody is always late for something
    if (s.f.road > 52 && this.due('horn', 14, 75 / clamp((s.f.road - 48) / 12, 0.3, 1.6))) { const p = this.spot(35, 260, 1, 1.5), n = pick(['horn_sedan', 'horn_small', 'horn_suv', 'horn_suv', 'horn_truck']), m = pick([[0.14], [0.13, 0.13], [0.45], [0.2, 0.9], [1.3]]); let d = 0; for (const q of m) { this.e.play(n, { ...p, spl: 98, ref: 3, dur: q, when: this.e.ac.currentTime + d, atk: 0.012, pitch: 1, trim: 0 }); d += q + 0.13; } }
  }
  speedOf(v) { return v.v ?? v.speed ?? 0; }
  dropCar(c) { c.tyre?.remove(); c.eng?.remove(); c.tyre = c.eng = c.v = null; c.vx = c.vz = c.acc = 0; }

  /** trains below the street are only heard down there (they reach the pavement as a faint rumble) */
  heard(kind, y) { const s = this.s; return y > this.c.heightAt(s.x, s.z) - 4 || s.below; }
  door(K, open, p) {
    if (!this.heard(K, p.y)) return; const at = { x: p.x, y: p.y + 1.5, z: p.z, ref: 3, bus: K === 'subway' ? 'inner' : 'world' }, P = (n, spl) => this.e.play(n, { ...at, spl });
    if (K === 'bus') P(open ? 'air_brake' : 'bus_door', 78); else if (K === 'subway') { if (!open) P('subway_chime', 80); P('tram_door', 72); } else if (K === 'tram') { P('tram_door', 70); if (!open) P('tram_chime', 72); } else if (K === 'train') { P('tram_door', 74); if (!open) P('go_chime', 78); }
  }

  // ---- TTC, GO, ferries (service `transit`)
  transit(dt) {
    const T = this.c.services.get('transit'), s = this.s, V = T?.vehicles; if (!V) return; this.mark = (this.mark || 0) + 1; if ((this.tk = (this.tk || 0) + 1) & 1) { this.tdt = dt; return; } dt += this.tdt || 0;
    for (const v of V.values ? V.values() : V) {
      if (v.near === false) continue;
      const o = v.object?.position || v.position || v, x = o.x, z = o.z; if (!Number.isFinite(x + z)) continue; const d = hyp(x - s.x, z - s.z); if (d > 420) continue; const y = (o.y ?? s.ground) + 1; let r = this.trans.get(v); if (!r) this.trans.set(v, r = { k: kindOf(v), sp: 0, x, z, h: 0, cv: 0, E: [], jt: 0, was: 0, doors: false });
      r.mark = this.mark; const q = dt > 0 ? Math.min(1, dt * 6) : 0; let vx = (x - r.x) / Math.max(dt, 1e-3), vz = (z - r.z) / Math.max(dt, 1e-3); if (vx * vx + vz * vz > 3600) vx = vz = 0; r.vx = (r.vx || 0) + (vx - (r.vx || 0)) * q; r.vz = (r.vz || 0) + (vz - (r.vz || 0)) * q; r.x = x; r.z = z; const sp = r.sp = hyp(r.vx, r.vz), K = r.k;
      if (sp > 0.6) { const h = Math.atan2(r.vx, -r.vz); let dh = h - r.h; dh = Math.atan2(Math.sin(dh), Math.cos(dh)); r.cv += (Math.abs(dh) / Math.max(dt, 1e-3) / sp - r.cv) * Math.min(1, dt * 2); r.h = h; } else r.cv *= 0.9;
      const seal = !this.heard(K, y), E = r.E, mk = (i, n, o) => E[i] ||= this.e.emitter(n, { ref: 7.5, size: 6, bus: K === 'subway' ? 'inner' : 'world', ...o }), set = (e, g, p) => { e.x = x; e.y = y; e.z = z; e.vx = r.vx; e.vz = r.vz; e.gain = seal ? g * 0.09 : g; e.pitch = p; e.lp = seal ? 170 : 20000; };
      if (K === 'tram' || K === 'subway' || K === 'train') {
        set(mk(0, K === 'subway' ? 'subway_roll' : 'tram_roll', { spl: K === 'tram' ? 75 : 84 }), sp < 0.3 ? 0 : Math.pow(sp / 11, 1.3), (K === 'train' ? 0.7 : 0.75) + Math.min(sp, 25) * 0.022); if (K !== 'train') set(mk(1, 'tram_motor', { spl: 60 }), sp < 0.3 ? 0 : 0.4 + Math.min(1, sp / 12), clamp(sp / 8.3, 0.2, 2)); else { set(mk(1, 'loco', { spl: 84, prio: 3 }), 1, 1 + sp * 0.006); set(mk(3, 'go_bell', { spl: 84, prio: 2 }), sp > 0.5 && sp < 9 ? 1 : 0, 1); }
        if (K !== 'train') set(mk(2, 'squeal', { spl: 84, prio: 2 }), clamp((r.cv - 0.026) / 0.03) * clamp(sp / 2) * (s.wet > 0.4 ? 0.35 : 1), 0.97 + sp * 0.004);
        if (K === 'tram' && d < 260) { const j = sp > 0.8 ? this.f?.junctionNear(x, z, 6) : 0; if (j && j !== r.jt) this.e.play('track_clunk', { x, y: y - 1, z, spl: 87, ref: 5, vx: r.vx, vz: r.vz }); if (j || sp > 0.8) r.jt = j || r.jt; if (sp > 1 && r.was <= 1 && r.idle > 4 && !this.bellEvents && Math.random() < 0.55) this.e.play(Math.random() < 0.8 ? 'gong_double' : 'gong_single', { x, y, z, spl: 84, ref: 7 }); r.idle = sp < 0.4 ? (r.idle || 0) + dt : sp > 1 ? 0 : r.idle; if (sp > 5 && d < 28 && this.t > (r.ding || 0)) { r.ding = this.t + rnd(35, 90); this.e.play('gong_double', { x, y, z, spl: 84, ref: 7 }); } }
      } else if (K === 'bus') { set(mk(0, 'bus_diesel', { spl: 71 }), 0.7 + sp * 0.03, 0.62 + (sp * 0.09) % 0.55); set(mk(1, s.wet > 0.45 ? 'tyre_wet' : 'tyre', { spl: 70 }), Math.pow(sp / 13.9, 1.5), 0.85 + sp * 0.01); } else set(mk(0, 'ferry_engine', { spl: 70, ref: 15, size: 15 }), 0.6 + sp * 0.1, 0.8 + sp * 0.05);
      const open = !!(v.doorsOpen ?? v.doors ?? (v.state === 'stopped' && sp < 0.1)); if (open !== r.doors) { r.doors = open; if (!this.doorEvents) this.door(K, open, { x, y, z }); } r.was = sp;
    }
    for (const [v, r] of this.trans) if (r.mark !== this.mark) { for (const e of r.E) e?.remove(); this.trans.delete(v); }
  }

  // ---- walkers of the `people` service: how many are about (crowd bed) and the footsteps of whoever passes close by
  people(dt) {
    const s = this.s, P = this.c.services.get('people'); if (!P?.near) return; const W = this.walkers ||= new Map(); if ((this.pt = (this.pt || 0) - dt) <= 0) { this.pt = 0.5; let L = null; try { L = P.near(s.x, s.z, 32); } catch { } s.people = L ? L.length : null; W.clear(); if (L && !s.cabin && s.h < 12) for (const a of L) if (hyp(a.x - s.x, a.z - s.z) < 8 && W.size < 4) W.set(a, { x: a.x, z: a.z, d: Math.random() * 0.7 }); }
    for (const [a, w] of W) { const m = hyp(a.x - w.x, a.z - w.z); w.x = a.x; w.z = a.z; if (m > 1) continue; w.d += m; if (w.d > 0.72) { w.d = 0; this.e.play(s.snow > 0.35 ? 'step_snow' : s.wet > 0.45 ? 'step_wet' : 'step_concrete', { x: a.x, y: (a.y ?? s.ground) + 0.1, z: a.z, spl: 55, pitch: 0.92 + Math.random() * 0.2 }); } }
  }
  // ---- `boats` service: island ferries (engine, departure horn) and the nearest motor boats
  boats(dt) {
    const B = this.c.services.get('boats'), s = this.s; if (!B || (this.bt = (this.bt || 0) + dt) < 0.1) return; const h = this.bt; this.bt = 0; const E = this.boatE ||= new Map(), run = (o, x, y, z, v, near, spl, pitch, big) => {
      let r = E.get(o); const d = hyp(x - s.x, z - s.z); if (d > near) { if (r) { r.e.remove(); E.delete(o); } return; } if (!r) E.set(o, r = { x, z, v, e: this.e.emitter('ferry_engine', { spl, ref: 12, size: big ? 14 : 4 }) }); const e = r.e; e.vx = (x - r.x) / h; e.vz = (z - r.z) / h; if (hyp(e.vx, e.vz) > 30) e.vx = e.vz = 0; r.x = e.x = x; e.y = y; r.z = e.z = z; e.gain = big ? 0.5 + Math.min(1, v / 5) : clamp(v / 6, 0.15, 1.3); e.pitch = pitch + v * 0.03; if (big && v > 0.6 && r.v <= 0.6) this.e.play('ferry_horn', { x, y: y + 8, z, spl: 112, ref: 8, roll: 18 }); r.v = v; };
    for (const f of B.ferries || []) { const p = f.object?.position; if (p) run(f, p.x, p.y + 2, p.z, Math.abs(f.v || 0), 700, 72, 0.85, true); } for (const b of B.list || []) if (b.k === 'motor' || b.k === 'taxi' || b.k === 'tour') run(b, b.x, 0.6, b.z, Math.abs(b.v || 0), 260, 68, b.k === 'tour' ? 0.9 : 1.5, false);
  }

  // ---- things that travel through (sirens, aircraft, skateboarders): straight or accelerating paths
  mover(name, o, life, step) { const e = this.e.emitter(name, { prio: 2, ...o }); this.movers.push({ e, life, t: 0, step }); return e; }
  move(dt) { const M = this.movers; for (let i = M.length - 1; i >= 0; i--) { const m = M[i], e = m.e; m.t += dt; e.x += e.vx * dt; e.y += e.vy * dt; e.z += e.vz * dt; e.fade = Math.min(1, m.t / 4, (m.life - m.t) / 4); m.step?.(e, m.t, dt); if (!m.step?.ownGain) e.gain = Math.max(0, e.fade) * (e.g0 ?? 1); if (m.t > m.life) { e.remove(); M.splice(i, 1); } } }

  // ---- animals
  nature() {
    const s = this.s, f = s.f, E = this.e, sun = s.sunY, day = clamp((sun + 0.08) / 0.12), dawn = s.hour < 11 ? clamp(1 - Math.abs(sun - 0.08) / 0.22) : 0, sum = s.season === 'summer', spr = s.season === 'spring', win = s.season === 'winter', calm = (1 - 0.75 * s.rain) * (1 - 0.6 * s.stormy); if (s.inside || s.h > 90) return;
    const tree = clamp(f.canopy * 3), act = day * calm * (win ? 0.3 : spr ? 1.5 : sum ? 1 : 0.55) * (1 + 3 * dawn), say = (n, o, r0, r1, h0, h1) => E.play(n, { ...this.spot(r0, r1, h0, h1), ref: 1, ...o });
    if (act * tree > 0.02 && this.due('song', 1.6 / (act * tree), 7 / (act * tree))) { const n = win ? pick(['chickadee', 'chickadee', 'sparrow', 'crow', 'bluejay']) : pick(['robin', 'robin', 'robin', 'cardinal', 'cardinal', 'chickadee', 'bluejay', 'crow', 'starling', ...(f.brook < 80 || f.shore < 200 ? ['redwing', 'redwing'] : [])]); say(n, { spl: { crow: 92, bluejay: 90, cardinal: 87, robin: 84 }[n] || 80, pitch: rnd(0.95, 1.05) }, 12, 75, 5, 15); }
    if (act > 0.05 && f.road > 48 && this.due('sparrow', 3 / act, 16 / act)) say('sparrow', { spl: 78, pitch: rnd(0.94, 1.06) }, 6, 35, 2, 8); if (act > 0.05 && f.mass > 4 && this.due('pigeon', 25, 80)) say('pigeon', { spl: 66 }, 5, 16, 3, 9);
    const lake = f.shore < 700 ? clamp(1 - Math.max(0, f.shore) / 700) : 0; if (lake > 0 && day * calm > 0.1 && this.due('gull', 2.5 / lake, 13 / lake)) { const p = this.spot(18, 120, 8, 35); E.play('gull', { ...p, spl: 94, ref: 1, vx: rnd(-7, 7), vz: rnd(-7, 7), pitch: rnd(0.93, 1.07) }); } if (!lake && f.mass > 3 && day * calm > 0.3 && this.due('gull2', 40, 150)) say('gull', { spl: 92 }, 60, 160, 25, 60);
    if (lake > 0.5 && !win && calm > 0.4 && this.due('goose', 28, 110)) say('goose', { spl: 94 }, 30, 140, 0, 12); if (sum && s.night > 0.4 && calm > 0.6 && this.due('hawk', 7, 34)) say('nighthawk', { spl: 90, pitch: rnd(0.96, 1.04), vx: rnd(-9, 9), vz: rnd(-9, 9) }, 40, 120, 30, 70);
    if ((sum || (s.month === 8 && s.wind < 9)) && sun > 0.35 && tree > 0.12 && !s.rain && this.due('cicada', 6 / tree, 26 / tree)) say('cicada', { spl: 96, pitch: rnd(0.95, 1.05) }, 18, 80, 7, 14);
    if (f.road < 63 && f.mass < 6 && f.shore > 0) { if (s.hour > 6.5 && s.hour < 23 && this.due('dog', 45, 170)) say('dog', { spl: 92, pitch: rnd(0.85, 1.2) }, 50, 170, 0.4, 0.8); if (s.night > 0.6 && tree > 0.1 && this.due('raccoon', 120, 420)) say('raccoon', { spl: 80 }, 15, 45, 0, 1); }
  }

  // ---- people, machines
  city() {
    const s = this.s, f = s.f, E = this.e, now = E.ac.currentTime, urb = clamp((f.road - 45) / 20), at = (p, r) => hyp(s.x - p[0], s.z - p[1]) < r, fair = s.rain < 0.15 && s.snow < 0.3, ped = footfall(s.hour), fx = (k, on, n, o) => { let e = this.fixed[k]; if (on && !e) this.fixed[k] = e = E.emitter(n, o); if (!on && e) { e.remove(); this.fixed[k] = null; } return e; };
    fx('drum', fair && s.season !== 'winter' && s.hour > 11.5 && s.hour < 23 && at(YDS, 420), 'buckets', { x: YDS[0] - 20, y: s.groundAt(YDS[0], YDS[1]) + 0.8, z: YDS[1] + 24, spl: 76, ref: 4, size: 2, prio: 3 });
    fx('game', s.month >= 3 && s.month <= 8 && s.rain < 0.3 && s.hour > 18.8 && s.hour < 22.4 && at(DOME, 1500), 'stadium', { x: DOME[0], y: 45, z: DOME[1], spl: 88, ref: 70, size: 90, air: 0.006, prio: 2 });
    if (this.due('siren', 70, 210)) this.siren(); if (s.hour > 6.8 && s.hour < 23 && this.due('plane', 160, 380)) this.plane(); if (this.due('heli', 500, 1300)) this.heli();
    if (!this.c.services.get('boats')?.ferries?.length && at(FERRY, 2600) && s.hour > 6.5 && s.hour < 23.5 && this.due('ferry', 240, 620)) E.play('ferry_horn', { x: FERRY[0], y: 9, z: FERRY[1], spl: 112, ref: 8, roll: 18 });
    for (const m of MARINAS) if (at(m, 260) && s.wind > 2.5 && this.due('halyard', 3, 14)) E.play('halyard', { x: m[0] + rnd(-60, 60), y: 7, z: m[1] + rnd(-30, 30), spl: 74, ref: 2, pitch: rnd(0.85, 1.15) });
    if (urb > 0.3 && s.f.mass > 2) { if (this.due('door', 18 / urb, 70 / urb)) E.play('car_door', { ...this.spot(12, 60, 0.8, 1), spl: 80, ref: 2, pitch: rnd(0.9, 1.1) }); if (this.due('hole', 14 / urb, 60 / urb)) E.play('manhole', { ...this.spot(15, 70, 0, 0.1), spl: 78, ref: 3, pitch: rnd(0.9, 1.1) }); }
    if (fair && ped * urb > 0.25 && s.season !== 'winter' && s.h < 40 && this.due('skate', 60, 200)) { const p = this.spot(24, 42, 0.1, 0.2), u = Math.random() < 0.5 ? 1 : -1, a = rnd(3.5, 5.5) * u, e = this.mover('skateboard', { ...p, vx: EX * a, vz: EZ * a, spl: 70, ref: 3, pitch: Math.abs(a) / 4 }, 13); e.x -= e.vx * 6; e.z -= e.vz * 6; if (Math.random() < 0.6) this.later(6, () => E.play('skate_pop', { x: e.x, y: e.y, z: e.z, spl: 82, ref: 2 })); }
    if (this.due('go', 130, 420) && this.f) { const r = this.f.nearestRail(s.x, s.z); if (r && r.d < 3500) { const u = hyp(r.x - 515, r.z + 314) < 900, p = { x: r.x, y: s.groundAt(r.x, r.z) + 5, z: r.z, ref: 30 }; if (u) this.mover('go_bell', { ...p, spl: 80, vx: EX * 5 }, 14); else for (let i = 0, d = 0; i < 4; i++) { E.play('go_horn', { ...p, spl: 98, roll: 18, variant: i === 2 ? 1 : 0, when: now + d }); d += i === 2 ? 1.3 : 3.6; } } }
    if (s.stormy > 0.6 && !this.c.modules.has('weather') && this.t - this.thunderSeen > 50 && this.due('storm', 14, 45)) { const a = rnd(6.28), d = rnd(400, 7000), x = s.x + Math.cos(a) * d, z = s.z + Math.sin(a) * d; this.c.services.get('sky')?.flash?.(x, z, clamp(1.3 - d / 7000, 0.3, 1)); this.thunder({ x, z }, true); }
  }
  siren() {
    const s = this.s; if (s.f.road < 35) return; const along = Math.random() < 0.5, u = Math.random() < 0.5 ? 1 : -1, sp = rnd(13, 19) * u, side = rnd(140, 1100) * (Math.random() < 0.5 ? 1 : -1), life = rnd(45, 80), dx = along ? NX : EX, dz = along ? NZ : EZ, px = along ? EX : NX, pz = along ? EZ : NZ, x0 = s.x + px * side - dx * sp * life / 2, z0 = s.z + pz * side - dz * sp * life / 2, fire = Math.random() < 0.35, o = { x: x0, y: s.ground + 2.5, z: z0, vx: dx * sp, vz: dz * sp, spl: 110, ref: 3, roll: 21, air: 0.014, lp: 6000 };
    if (fire) { this.mover('siren_q', { ...o, spl: 112 }, life); this.later(life * 0.45, () => { const m = this.movers.find(q => q.e.name === 'siren_q'); if (m) for (const [d, l] of [[0, 0.5], [0.7, 1.2]]) this.e.play('horn_truck', { x: m.e.x, y: 3, z: m.e.z, spl: 112, ref: 3, dur: l, when: this.e.ac.currentTime + d, pitch: 0.8 }); }); }
    const w = this.mover('siren_wail', o, life), y = this.mover('siren_yelp', o, life), sw = [rnd(10, 18), rnd(20, 26), rnd(36, 48)]; for (const [e, q] of [[w, 0], [y, 1]]) { const m = this.movers.find(m => m.e === e); m.step = (e, t) => { const yelp = t > sw[0] && t < sw[1] || t > sw[2]; e.gain = +(yelp === !!q) * Math.max(0, e.fade); }; m.step.ownGain = true; }
  }
  plane() { // westbound departure from Billy Bishop: roll, climb over the harbour, turn away
    if (this.c.services.get('aircraft')) return; const p = Math.random() < 0.8, e = this.mover(p ? 'turboprop' : 'floatplane', { x: -90, y: 3, z: 1475, spl: p ? 100 : 94, ref: 30, vx: -0.1, vz: 0.03, air: 0.003, size: 20 }, 85, (e, t, dt) => { const sp = Math.min(p ? 80 : 45, t * (p ? 3.6 : 2.6)), a = -Math.PI / 2 - TILT + Math.min(0, -(t - 38) * 0.02); e.vx = Math.sin(a) * sp; e.vz = -Math.cos(a) * sp; e.vy = t > 18 ? 5.5 : 0; e.pitch = t < 45 ? 1 : 0.93; }); return e;
  }
  heli() { const s = this.s; if (hyp(s.x - 300, s.z + 1400) > 5000) return; const a = rnd(6.28), d = 2600, T = 60; this.mover('helicopter', { x: 738 + Math.cos(a) * d, y: 420, z: -1240 + Math.sin(a) * d, vx: -Math.cos(a) * d / T, vy: -5, vz: -Math.sin(a) * d / T, spl: 96, ref: 30, size: 12 }, T); }

  thunder(d, own) {
    if (!own) this.thunderSeen = this.t; const s = this.s; if (!s) return; let x = d.x, z = d.z, r = d.distance ?? d.dist; if (!Number.isFinite(x + z)) { r ??= rnd(800, 6000); const a = rnd(6.28); x = s.x + Math.cos(a) * r; z = s.z + Math.sin(a) * r; } r = hyp(x - s.x, z - s.z);
    const n = r < 1100 ? 'thunder_near' : r < 3600 ? 'thunder_mid' : 'thunder_far', wait = d.delay ?? r / 343, q = Math.max(1, r), k = Math.min(q, 60); this.later(wait, () => { const x2 = this.s.x + (x - s.x) / q * k, z2 = this.s.z + (z - s.z) / q * k; this.e.play(n, { x: x2, y: this.s.y + 30, z: z2, spl: clamp(104 - 13 * Math.log10(q / 300), 70, 106) + (d.strength ? lg(d.strength) : 0), ref: 100, occ: false, sync: true, force: true, size: 200, pitch: rnd(0.93, 1.05), rev: 0.6 }); });
    if (r < 1100) this.e.bank.load('thunder_near');
  }

  // ---- accessible crossing signals (real locations): cuckoo = north-south walk, chirp = east-west, locator tick at the button
  crossings() {
    const s = this.s, A = this.f?.aps, now = this.t; if (!A || s.inside || s.h > 25) return; if (now > this.apsT) { this.apsT = now + 2; const B = this.aps; B.length = 0; for (let i = 0; i < A.length; i += 3) { const d = hyp(A[i] - s.x, A[i + 1] - s.z); if (d < 75) B.push([d, i]); } B.sort((a, b) => a[0] - b[0]); if (B.length > 2) B.length = 2; }
    const R = this.c.services.get('roads'); for (const [, i] of this.aps) {
      const x = A[i], z = A[i + 1], fixed = A[i + 2]; let ns = false, ew = false; const sg = R?.signalsNear?.(x, z, 30)?.[0];
      if (sg?.arms && R.walkState) sg.arms.forEach((a, k) => { let w = null; try { w = R.walkState(sg.id, k); } catch { } if (w?.state !== 'w') return; const h = Number.isFinite(a.h) ? a.h * Math.PI / 180 : null; if (h === null) { if (a.p) ew = true; else ns = true; } else if (Math.abs(Math.cos(h + TILT)) > 0.7) ew = true; else ns = true; });   // crossing the north leg means walking east-west
      else { const c = (now + i * 7.3) % 80; ns = c < 9; ew = c > 40 && c < 49; }
      const key = 'w' + i, st = this.next[key] || (this.next[key] = { on: 0, t: 0, ped: false, loc: 0 }), on = ns ? 1 : ew ? 2 : 0; if (on !== st.on) { st.on = on; st.n = 0; st.ped = fixed || Math.random() < 0.2 + 0.5 * footfall(s.hour) * clamp(s.f.shops / 6); }
      const lvl = clamp(this.e.amb + 6, 58, 82); if (on && st.ped && now > st.t && st.n < 5) { st.t = now + (on === 1 ? 1.45 : 1.0); st.n++; for (const q of [-1, 1]) this.e.play(on === 1 ? 'aps_cuckoo' : 'aps_chirp', { x: x + EX * 9 * q + NX * 9, y: s.ground + 2.4, z: z + EZ * 9 * q + NZ * 9, spl: lvl, ref: 2, when: this.e.ac.currentTime + (q > 0 ? 0.5 : 0) * (on === 1 ? 1.4 : 1), sync: true }); }
      if (now > st.loc && !on) { st.loc = now + 1; const a = (Math.atan2(s.z - z, s.x - x) + TILT) / (Math.PI / 2), k = (Math.floor(a) + 0.5) * Math.PI / 2 - TILT; this.e.play('aps_locator', { x: x + Math.cos(k) * 12, y: s.ground + 1.1, z: z + Math.sin(k) * 12, spl: clamp(this.e.amb - 4, 48, 72), ref: 1 }); }
    }
  }

  // ---- bells
  clocks() {
    const s = this.s, H = s.hour, q = Math.floor(H * 4), d = hyp(s.x - HALL[0], s.z - HALL[1]), frozen = !s.running; let ring = false, k = q; if (this.hourSeen !== null && q !== this.hourSeen && !frozen) ring = true; this.hourSeen = q; if (frozen && d < 650 && this.due('clock', 45, 420)) { ring = true; k = Math.round(H) * 4; }
    if (ring && d < 1900) { const now = this.e.ac.currentTime, o = { x: HALL[0], y: 90, z: HALL[1], ref: 12, roll: 18, size: 6, prio: 3 }, n = ((k % 4) + 4) % 4; let t = 0; for (let i = 0; i < (n || 4); i++) for (const p of [1.189, 1, 0.794]) { this.e.play('bell_quarter', { ...o, spl: 90, pitch: p, when: now + t }); t += p < 0.8 ? 1.5 : 0.85; } if (!n) { const c = ((k / 4 + 11) % 12) + 1; for (let i = 0; i < c; i++) this.later(t + 2 + i * 3.1, () => this.e.play('bell_cityhall', { ...o, spl: 98 })); } }
    // St James: the ring of twelve, Sundays from about ten past ten: rounds, then plain hunt
    const dj = hyp(s.x - JAMES[0], s.z - JAMES[1]); if (s.weekday === 0 && H > 10.15 && H < 11 && dj < 1600) { if (this.t >= (this.nextRow || 0)) { const R = this.perm ||= [...Array(12).keys()], r = this.row++, p = R.slice(); if (r % 60 > 7) { for (let i = r & 1; i < 11; i += 2) { const a = p[i]; p[i] = p[i + 1]; p[i + 1] = a; } } else if (r % 60 === 0) p.sort((a, b) => a - b); this.perm = p; const G = 0.225, now = this.e.ac.currentTime; p.forEach((b, i) => this.e.play('bell_ring', { x: JAMES[0], y: 45, z: JAMES[1], spl: 90, ref: 12, roll: 18, size: 6, pitch: SCALE[11 - b] / 1.4983, when: now + i * G + rnd(0.012), dur: 1.5, rel: 1.2 })); this.nextRow = this.t + 12 * G + (r & 1 ? G : 0); } }
  }
}
