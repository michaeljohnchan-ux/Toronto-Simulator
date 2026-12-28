// The edge of the map for whoever the player is: on foot, in a car or flying they walk into the mist, it closes over the screen, and they come out at the nearest transit stop on the map;
// passengers are set down at the last stop their line has on the map. Where the edge is and what the mist looks like: core/edge.js.
import { edgeDist, pullIn, inside, fade, TURN, THICK } from '../../core/edge.js';
import { clamp } from '../../core/util.js';
import { AREA } from '../../core/area.js';
const DEG = 180 / Math.PI, HEART = AREA.heart, KEEP = THICK + 20;           // HEART: the middle of the area, what you look towards; KEEP: clear of the mist that closes around you
const FOOT = { sidewalk: 0, paving: 1, plaza: 0, path: 2, platform: 3, grass: 5, garden: 9, gravel: 6, dirt: 7, wood: 3, sand: 7, curb: 9, court: 9, pitch: 9 };

export class EdgeGuard {
  constructor(P) { this.P = P; this.state = null; this.t = 0; this.x = this.z = NaN; this.trips = 0; }
  get S() { return this.P.ctx.services; }
  update(dt) {
    const P = this.P, p = P.position; if (this.state) return this.run(dt); if (P.passive || P.cine.rail || !P.opened || P.hold) { this.x = NaN; return; }
    const d = edgeDist(p.x, p.z); if (d > 2 * THICK) { this.x = NaN; return; } const step = Number.isFinite(this.x) && dt > 0 ? (this.d - d) / dt : 0; this.x = p.x; this.d = d;        // speed towards the edge
    if (d > TURN + clamp(step * 0.6, 0, 160)) return; const v = this.S.get('transit')?.riding || null, r = P.mode === 'ride' ? P.ride.o : null;
    this.state = 'out'; this.t = 0; this.dur = step > 60 ? 0.35 : 0.7; this.from = [p.x, p.z]; this.line = v ? v.route : null; this.why = r ? `${v ? (v.mode === 'subway' ? 'Line ' + v.route.id : v.headsign || v.route.name) : 'The ferry'} goes on beyond the map` : 'The map ends here'; this.ferry = !!r && !v; P.emit('edge', { state: 'out' });
  }
  /** nearest stop, station entrance or ferry dock on the map */
  stop() {
    const [x, z] = this.from, T = this.S.get('transit'); let b = null; const q = !this.ferry && T?.stopNear?.(x, z, KEEP, this.line); if (q) b = q; let bd = b ? Math.hypot(b.x - x, b.z - z) : 1e9;
    if (!this.line) for (const f of this.S.get('boats')?.ferries || []) for (const k in f.ends) { const e = f.ends[k], d = Math.hypot(e[0] - x, e[1] - z); if (d < bd && inside(e[0], e[1], KEEP)) { bd = d; b = { name: 'the ferry docks', x: e[0], z: e[1], dock: true }; } }
    if (!b) { const [a, c] = pullIn(x, z, KEEP + 60); b = { name: '', x: a, z: c }; } return b;
  }
  /** a place to stand by the stop: dry, clear of walls, off the carriageway and the tracks */
  spot(s) {
    const w = this.P.world, G = this.S.get('ground'), R = this.S.get('roads'), B = this.S.get('buildings'); let b = null, bs = 1e9;
    for (let r = 0; r <= 45 && !(b && r > bs + 1); r += r < 12 ? 1.5 : 3) for (let i = 0, n = r ? Math.max(8, Math.ceil(r * 1.4)) : 1; i < n; i++) {
      const a = i / n * 6.2832, x = s.x + Math.cos(a) * r, z = s.z + Math.sin(a) * r, k = G?.classAt?.(x, z), c = k == null ? 4 : FOOT[k]; if (c === undefined || r + c >= bs || !inside(x, z, KEEP - 30)) continue; const y = w.ground(x, z); if (!Number.isNaN(w.wy) || B?.at?.(x, z)) continue;
      if (w.blocked(x, z, 0.55, y + 0.45, y + 1.9)) continue; const q = R?.nearest?.(x, z, { maxDist: 14, y }); if (q && q.dist < q.width / 2 + 0.4 && q.cls !== 'path' && q.cls !== 'footway' && Math.abs(q.y - y) < 2) continue; bs = r + c; b = [x, z];
    }
    return b || w.findFree(s.x, s.z, null, 0.5, 1.9, 120) || [s.x, s.z];
  }
  /** yaw along the street towards downtown, or straight at it where no street leads there */
  look(x, z) { const dx = HEART[0] - x, dz = HEART[1] - z, l = Math.hypot(dx, dz) || 1, q = this.S.get('roads')?.nearest?.(x, z, { maxDist: 30 }); if (q) { const h = q.heading, k = (Math.sin(h) * dx - Math.cos(h) * dz) / l; if (Math.abs(k) > 0.35) return (k > 0 ? h : h + Math.PI) * DEG; } return Math.atan2(dx, -dz) * DEG; }
  name(s, x, z) { if (s.dock || /station$/.test(s.name)) return s.name; let w = null; try { w = this.S.get('ui')?.where?.(x, z); } catch { } return w?.street && w.cross && w.near < 90 ? `${w.street} at ${w.cross}` : s.name || w?.street || ''; }
  run(dt) {
    const P = this.P, p = P.position; this.t += dt;
    if (this.state === 'out') {
      fade.value = clamp(this.t / this.dur); if (P.mode !== 'ride' && edgeDist(p.x, p.z) < 4) { const [x, z] = pullIn(p.x, p.z, 5), c = P.car; p.x = x; p.z = z; P.fly.v.set(0, 0, 0); if (c) { c.x = x; c.z = z; c.vx = c.vz = 0; } P.place(); }
      if (fade.value < 1) return; P.input.setEnabled(false); const s = this.to = this.stop(), c = P.car;
      if (P.mode !== 'walk') P.setMode('walk'); if (c) { const i = P.cars.indexOf(c); if (i >= 0) { P.beams.set(c, 0); c.dispose(); P.cars.splice(i, 1); } }           // the car stays behind in the mist
      P.teleport(s.x, s.z, this.look(s.x, s.z)); this.state = 'wait'; this.t = 0; this.calm = 0; return;
    }
    if (this.state === 'wait') {        // the streets around the stop load behind the mist
      this.calm = !P.hold && !P.ctx.tiles.busy ? this.calm + 1 : 0; if (this.t < 0.4 || (this.calm < 12 && this.t < 7)) return; const s = this.to, [x, z] = this.spot(s); P.teleport(x, z, this.look(x, z)); const n = this.name(s, x, z); this.state = 'in'; this.t = 0; this.trips++;
      P.input.setEnabled(!P.blocked && !P.disabled); P.toast(`${this.why}. You're at ${n || 'the last stop on it'}`, 6000); P.emit('edge', { state: 'in', x, z, name: n }); return;
    }
    fade.value = 1 - clamp((this.t - 0.15) / 1.3); if (fade.value <= 0) { fade.value = 0; this.state = null; this.x = NaN; }
  }
}
