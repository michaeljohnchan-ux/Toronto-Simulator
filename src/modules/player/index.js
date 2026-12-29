// Player: movement, vehicles, cameras, input. Service `player` (see docs/ARCHITECTURE.md). Angles in the public API are DEGREES
// (yaw 0 = north/-Z, 90 = east/+X, pitch + = up), same as engine.setCam; inside this folder they are radians.
import * as THREE from 'three';
import { clamp, lerp, smoothstep } from '../../core/util.js';
import { Input, typing } from './input.js';
import { World } from './world.js';
import { Walk } from './walk.js';
import { Fly, Cinematic, introKeys, dropKeys, TOUR, LANDING } from './fly.js';
import { Car, CAMS } from './drive.js';
import { Bike, createBike } from './bike.js';
import { Ride } from './ride.js';
import { Beams } from './beams.js';
import { Body } from './body.js';
import { Touch, MiniHud } from './touch.js';
import { EdgeGuard } from './edge.js';
import { inside } from '../../core/edge.js';

export const order = 1;                 // first: everyone else sees this frame's camera
const RAD = Math.PI / 180, DEG = 180 / Math.PI, vehicleFiles = import.meta.glob('../traffic/vehicles.js');
const store = { get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { } } };
const calm = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } };
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const CAR_TYPES = ['sedan', 'suv', 'hatch', 'pickup'], CAR_COL = [0x8c1c1c, 0x20364f, 0xd9dcdc, 0x2b2d30, 0x5d6b58];

class Player {
  constructor(ctx) {
    this.ctx = ctx; this.camera = ctx.camera; this.engine = ctx.engine; this.position = new THREE.Vector3(LANDING.x, 0, LANDING.z); this.yaw = this.camYaw = LANDING.yaw * RAD; this.pitch = this.camPitch = 0; this.velocity = new THREE.Vector3(); this.prev = new THREE.Vector3(); this.time = 0;
    this.settings = { sensitivity: 1, invertY: false, fov: 68, headBob: false, bobAmount: 1, motionFx: !calm(), smoothing: 0.5, pointerLock: true, walkSpeed: 1, third: true, thirdDistance: 3.2, ...store.get('tosim.player.settings') };
    this.world = new World(ctx); this.input = new Input(ctx, this.settings); this.walk = new Walk(this); this.fly = new Fly(this); this.ride = new Ride(this); this.cine = new Cinematic(this); this.beams = new Beams(this); this.body = new Body(this); this.touch = new Touch(this); this.hud = null;
    this.mode = 'walk'; this.passive = ctx.params.has('shot'); this.hold = null; this.car = null; this.cars = []; this.cam = 0; this.nearCars = []; this.pool = []; this.fovNow = this.settings.fov; this.blend = 1; this.bp = new THREE.Vector3(); this.bq = new THREE.Quaternion(); this.safe = []; this.outside = true; this.tick = 0; this.nearHint = 0.12; this.glide = null; this.avatar = null; this.target = null; this.horn = false;
    ctx.events.on('teleport', () => { if (!this.self) this.fromCamera(); });
    ctx.services.when('roads').then(T => T.addObstacles?.(add => { const p = this.position, v = this.veh; if (this.passive || this.cine.rail) return; if (!v && this.mode === 'walk' && !this.glide) add(p.x, p.z, 0.5, this.velocity.x, this.velocity.z, 1);
      for (const c of this.cars) { const s = Math.sin(c.yaw), k = -Math.cos(c.yaw), on = c === v, w = c.isBike ? 0.5 : c.dims.width / 2, e = Math.max(0, c.dims.length / 2 - w); for (const f of c.isBike ? [0] : [-e, 0, e]) add(c.x + s * f, c.z + k * f, w, on ? c.vx : 0, on ? c.vz : 0, on ? 1 : 0); } }));
    const save = () => this.save(); addEventListener('pagehide', save); document.addEventListener('visibilitychange', () => document.hidden && save());
  }
  emit(t, d) { this.ctx.events.emit(t, d); }
  get ui() { return this.ctx.services.get('ui'); }
  toast(text, ms) { const u = this.ui; if (u?.toast) u.toast(text, ms ? { ms } : undefined); else (this.hud ||= new MiniHud(this.ctx.ui)).toast(text, ms); }
  get veh() { return this.mode === 'drive' || this.mode === 'bike' ? this.car : null; }
  get speedKmh() { return (this.veh ? this.veh.speed : this.mode === 'ride' ? this.ride.v : this.velocity.length()) * 3.6; }
  set(k, v) { if (!(k in this.settings)) return; this.settings[k] = v; const s = { ...this.settings }; store.set('tosim.player.settings', s); this.emit('player:settings', s); }
  emitCamera() { this.emit('player:camera', { view: this.view }); }
  get view() { return this.mode === 'drive' ? CAMS[this.cam] : (this.mode === 'walk' || this.mode === 'bike' || this.mode === 'ride') && this.body.on ? 'third' : 'first'; }

  // ---- mode changes
  enterMode(m) {
    const prev = this.mode; this.mode = m; this.startBlend(); this.touch.mode(m); this.arrow = null; if (m !== prev) { this.emit('mode', { mode: m, prev, vehicle: this.veh?.name || null, toString() { return m; } }); }
  }
  startBlend(t = 0.55) { this.bp.copy(this.camera.position); this.bq.copy(this.camera.quaternion); this.blend = 0; this.blendT = t; }
  cut() { this.blend = 1; this.camYaw = this.yaw; this.camPitch = this.pitch; }
  setMode(m, opt = {}) {
    if (m === 'bird' || m === 'heli') m = 'tour'; if (this.passive) { this.passive = false; this.opened = true; this.fromCamera(true); } const from = this.mode;
    if (this.cine.rail && m !== 'tour') this.stopCine();
    if (this.body.seq) this.body.cancel(); if (m === from && !this.glide) { if (m === 'drive' || m === 'bike') return !!this.car; if (m !== 'tour') return true; }
    if (m === 'ride') { if (opt.object || opt.isObject3D) return this.attach(opt); return this.rideNearest(); }
    if (m === 'drive' || m === 'bike') return this.takeVehicle(m, opt);
    if (!['walk', 'fly', 'tour'].includes(m)) return false;
    const out = this.leave(); this.glide = null; this.hold = null;
    if (m === 'fly') { if (out) this.position.copy(this.camera.position); else if (from === 'walk') this.position.y += lerp(1.68, 1.02, this.walk.crouch); this.pitch = clamp(this.pitch, -1.5, 1.5); this.fly.enter(from === 'fly' || from === 'tour' ? 0 : 0.7); this.enterMode('fly'); if (this.walk.arm) this.position.copy(this.camera.position); }
    else if (m === 'tour') { this.enterMode('tour'); this.cine.play(TOUR, { loop: true, name: 'tour' }); this.toast('Sky tour. Move to take over', 4000); }
    else { if (from === 'fly' || from === 'tour') this.land(); else { if (out) this.position.set(out[0], out[1], out[2]); this.walk.enter(); this.enterMode('walk'); this.pitch = clamp(this.pitch, -0.6, 0.6); } }
    return true;
  }
  /** get out of whatever the player is in; returns the exit spot */
  leave() {
    let s = null; if (this.car) { const c = this.car; s = c.exitSpot(); this.yaw = c.yaw + (c.lookY || 0); this.pitch = 0; c.veh?.setInterior?.(false); c.park(); this.car = null; this.emit('engine', { on: false, rpm: 0, throttle: 0, speed: 0, gently: this.body.on }); this.setHorn(false); } else if (this.mode === 'ride' && this.ride.o) { s = this.ride.exitSpot(); const o = this.ride.o, src = this.ride.src; this.ride.o = null; try { o.onExit?.(src); } catch (e) { console.error('ride exit', e); } } return s;
  }
  /** from the air: glide down to the nearest dry, open spot */
  land() {
    const w = this.world, p = this.position; let g = w.floorAt(p.x, p.z, p.y, 0.3), x = p.x, z = p.z; if (w.wy > g || w.blocked(x, z, 0.4, g + 0.45, g + 1.8)) { const q = w.findFree(x, z, null, 0.45, 1.8, 120); if (q) { [x, z] = q; g = w.floorAt(x, z, p.y, 0.3); } else if (w.wy > g) g = w.wy - 1.4; }
    this.walk.enter(); this.enterMode('walk'); this.blend = 1; const H = p.y - 1.68 - g; if (H < 0.6) { p.set(x, g, z); return; } this.glide = { t: 0, dur: clamp(0.7 + H / 260, 0.8, 2.6), a: p.clone(), x, y: g, z, p0: this.pitch };
  }
  updateGlide(dt) {
    const g = this.glide; g.t += dt / g.dur; const k = clamp(g.t), e = 1 - (1 - k) ** 2.6, y0 = g.a.y, y1 = g.y + 1.68; if (k > 0.6) { const f = this.world.floorAt(g.x, g.z, g.y + 1, 0.5); if (Math.abs(f - g.y) < 3) g.y = f; }
    this.position.set(lerp(g.a.x, g.x, smoothstep(0, 0.75, k)), lerp(y0, y1, e) - 1.68, lerp(g.a.z, g.z, smoothstep(0, 0.75, k))); this.pitch = lerp(g.p0, clamp(g.p0, -0.12, 0.35), e); if (k >= 1) { this.glide = null; this.position.y = g.y; this.walk.enter(); this.emit('land', { speed: 4, surface: this.surfaceAt(g.x, g.z), x: g.x, y: g.y, z: g.z }); }
  }

  // ---- vehicles
  async makeCar(type, color, pose, name) { const f = Object.values(vehicleFiles)[0], m = f && await f().catch(() => null); if (!m?.createVehicle) return null; const v = m.createVehicle(this.ctx, type, color); this.ctx.scene.add(v.object); return new Car(this, v, pose, { name: name || type }); }
  /** Put the player at the wheel of a vehicle made with createVehicle() (or a Car/Bike of this module). pose {x,y,z,yaw degrees} */
  enterVehicle(v, pose) {
    let c = v; if (!(v instanceof Car) && !(v instanceof Bike)) { if (!v?.object || !v.dims) return false; const o = v.object, p = pose || { x: o.position.x, y: o.position.y, z: o.position.z, yaw: -o.rotation.y * DEG }; if (!o.parent) this.ctx.scene.add(o); c = new Car(this, v, { ...p, yaw: p.yaw * RAD }, { name: v.name || v.type }); }
    this.leave(); this.glide = null; c.unpark(); c.lookY = c.lookP = 0; c.camYaw = undefined; c.arm = undefined; this.car = c; if (!this.cars.includes(c)) this.cars.push(c); this.position.set(c.x, c.y, c.z); this.enterMode(c.isBike ? 'bike' : 'drive'); this.applyView(); this.trimCars();
    if (!this['hint' + this.mode]) { this['hint' + this.mode] = true; if (!this.touch.on) this.toast(c.isBike ? 'W pedal, S brake, A and D steer, Shift sprint, V camera, E get off' : 'W and S drive, A and D steer, Space handbrake, V camera, B horn, L lights, E get out', 5200); } return true;
  }
  /** get in step by step when the body is on show, else at once */
  board(c) { if (!this.cars.includes(c)) this.cars.push(c); if (this.body.board(c)) return true; return this.enterVehicle(c); }
  trimCars() { while (this.cars.length > 4) { const i = this.cars.findIndex(c => c !== this.car); this.beams.set(this.cars[i], 0); this.cars[i].dispose(); this.cars.splice(i, 1); } }
  applyView() { if (this.car && !this.car.isBike) this.car.veh.setInterior?.(CAMS[this.cam] === 'cockpit'); }
  takeVehicle(kind, opt = {}) {
    const bike = kind === 'bike', p = this.position; let best = null, bd = opt.spawn ? -1 : 14; for (const c of this.cars) { const d = Math.hypot(c.x - p.x, c.z - p.z); if (c !== this.car && !!c.isBike === bike && d < bd && Math.abs(c.y - p.y) < 4) { best = c; bd = d; } } if (best) return this.enterVehicle(best);
    if (!bike && !opt.spawn && this.takeTraffic(8)) return true; const s = this.spawnPose(bike, opt); if (!s) { this.toast(bike ? 'No room for a bike here' : 'No road nearby'); return false; }
    if (bike) { const m = createBike(this.ctx), b = new Bike(this, m, s, { name: 'Bike Share' }); this.ctx.scene.add(m.object); return this.gently ? this.board(b) : this.enterVehicle(b); }
    if (this.making) return true; this.making = true; const i = Math.floor(Math.random() * 20); this.makeCar(opt.type || CAR_TYPES[i % 4], opt.color ?? CAR_COL[i % 5], s, opt.name).then(c => { this.making = false; if (c) this.enterVehicle(c); }, e => { this.making = false; console.error('vehicle', e); }); return true;
  }
  /** nearest carriageway from the `roads` service, else open ground around the player */
  spawnPose(bike, opt) {
    const w = this.world, p = this.position, R = this.ctx.services.get('roads'), l = R?.laneAt?.(p.x, p.z), r = l || R?.nearest?.(p.x, p.z); let x = p.x, z = p.z, yaw = this.yaw; if (opt.x != null) { x = opt.x; z = opt.z; if (opt.yaw != null) yaw = opt.yaw * RAD; } else if (r && r.dist < (bike ? 25 : 160)) { const h = r.heading ?? yaw; yaw = !l && Math.cos(h - yaw) < 0 && !r.oneway ? h + Math.PI : h; x = r.x; z = r.z; }
    const high = this.mode === 'fly' || this.mode === 'tour' ? null : p.y, q = w.findFree(x, z, high, bike ? 0.6 : 2.5, 1.5, 70); if (!q) return null; w.ready(q[0], q[1]); return { x: q[0], z: q[1], y: high == null ? w.ground(q[0], q[1]) : w.floorAt(q[0], q[1], high, 1.2), yaw };
  }
  /** `roads`.vehiclesNear entries near the player, normalised for collisions (metres, radians clockwise from north) */
  scanTraffic(x, z, r) {
    const V = this.ctx.services, out = this.nearCars; out.length = 0; const T = V.get('roads'), B = V.get('transit'); try { const l = T?.vehiclesNear?.(x, z, r); if (l) for (const v of l) this.addNear(out, v, v.dims, 'car'); const q = B?.sectionsNear?.(x, z, r + 12); if (q) for (const v of q) this.addNear(out, v, v, 'transit'); } catch (e) { if (!this.scanErr) { this.scanErr = true; console.error('player: vehicles near', e); } } return out;
  }
  addNear(out, v, d, kind) { if (!Number.isFinite(v.x) || out.length > 40) return; const n = out.length, q = this.pool[n] || (this.pool[n] = {}); q.ref = v; q.kind = kind; q.x = v.x; q.z = v.z; q.y = Number.isFinite(v.y) ? v.y : this.position.y; q.yaw = v.yaw ?? v.heading ?? 0; q.len = d?.length > 1 ? d.length : 4.6; q.r = (d?.width > 0.5 ? d.width : 1.85) / 2; const s = v.speed || 0; q.vx = Math.sin(q.yaw) * s; q.vz = -Math.cos(q.yaw) * s; q.mass = 340 * q.len * q.r * 1.05; out.push(q); }
  /** moving vehicles push a pedestrian aside instead of passing through */
  shove(p) { const x = p.x, z = p.z; this.nudge(p); if (p.x === x && p.z === z) return; const w = this.world, y0 = p.y + 0.46, y1 = p.y + this.walk.height; if (w.push(p.x, p.z, 0.32, y0, y1)) { p.x = w.px; p.z = w.pz; if (!w.clear) { p.x = x; p.z = z; return; } } if (w.crosses(x, z, p.x, p.z, y0, y1)) { p.x = x; p.z = z; } }      // never through a wall
  nudge(p) { const L = this.nearCars; for (let i = 0; i < L.length; i++) { const q = L[i]; if (p.y > q.y + 1.4 || p.y < q.y - 1.6) continue; const s = Math.sin(q.yaw), c = -Math.cos(q.yaw), dx = p.x - q.x, dz = p.z - q.z, f = dx * s + dz * c, r = -dx * c + dz * s, hl = q.len / 2 + 0.3, hw = q.r + 0.3; if (Math.abs(f) >= hl || Math.abs(r) >= hw) continue; const ox = hw - Math.abs(r), oz = hl - Math.abs(f); if (ox < oz) { const k = ox * Math.sign(r || 1); p.x -= c * k; p.z += s * k; } else { const k = oz * Math.sign(f || 1); p.x += s * k; p.z += c * k; } } }
  /** nearest traffic car the traffic module lets us take: roads.takeVehicle(v) -> {type,color,x,y,z,yaw} | createVehicle() result */
  takeTraffic(r) {
    const b = this.nearTraffic(r), T = this.ctx.services.get('roads'); if (!b) return false; const t = b.parked ? T.takeParked(b.v) : T.takeVehicle(b.v); if (!t) return false; if (this.making) return true; this.making = true; this.near = null;
    this.makeCar(t.type, t.color, { x: t.x, y: t.y, z: t.z, yaw: t.yaw }, t.name).then(c => { this.making = false; const g = this.gently; this.gently = false; if (c) { if (g) { this.board(c); return; } this.enterVehicle(c); if (t.speed) { c.vx = Math.sin(c.yaw) * t.speed * 0.5; c.vz = -Math.cos(c.yaw) * t.speed * 0.5; } } }, e => { this.making = false; console.error('vehicle', e); }); return true;
  }
  setHorn(v) { if (v === this.horn) return; this.horn = v; this.emit('horn', { on: v, bike: !!this.car?.isBike, x: this.position.x, y: this.position.y + 1, z: this.position.z }); }

  // ---- passengers
  attach(o) { if (this.cine.rail) this.stopCine(); if (this.passive) this.passive = false; const was = this.mode; if (was === 'ride') this.ride.o = null; else this.leave(); this.glide = null; this.hold = null; if (!this.ride.enter(o)) return false; this.enterMode('ride'); this.toast(this.touch.on ? 'EXIT to get off' : `${this.ride.o.name ? 'Aboard ' + this.ride.o.name + '. ' : ''}E to get off${this.ride.o.seats ? ', C to sit down' : ''}`, 4000); return true; }
  detach(force = true) { if (this.mode !== 'ride') return false; const o = this.ride.o; if (!force && o) { let ok = true; try { ok = o.canExit ? o.canExit() : this.ride.v < 2.5; } catch { } if (!ok) { this.toast(o.exitMessage || 'Wait for the next stop'); return false; } if (this.ride.path || this.ride.leave(() => this.setMode('walk'))) return true; } return this.setMode('walk'); }
  rideNearest() { const T = this.ctx.services.get('transit'); let ok = false; try { ok = T?.boardNearest?.(this.position.x, this.position.z); } catch (e) { console.error(e); } if (!ok && this.mode !== 'ride') this.toast('Walk to a streetcar stop, station or ferry dock and press E to board'); return !!ok; }

  // ---- placement
  /** yaw in degrees. y = feet height (deck, observation floor); omitted = street level (or current height above ground when flying) */
  teleport(x, z, yaw, y) {
    if (!Number.isFinite(x) || !Number.isFinite(z)) return; this.passive = false; if (this.cine.rail) this.stopCine(); if (this.mode === 'ride' || this.mode === 'tour') { this.leave(); this.enterMode('walk'); } const agl = this.mode === 'fly' ? Math.max(3, this.position.y - this.world.ground(this.position.x, this.position.z)) : 0; this.glide = null; if (yaw != null) this.yaw = yaw * RAD; this.pitch = this.mode === 'fly' ? this.pitch : 0; this.world.prefetch(x, z);
    const g = this.world.ground(x, z), wet = this.world.wy === this.world.wy; this.position.set(x, y ?? (wet ? this.world.wy : g) + agl, z); this.velocity.set(0, 0, 0); this.walk.enter(); this.fly.v.set(0, 0, 0); if (this.car) this.car.reset({ x, y: this.position.y, z, yaw: yaw != null ? yaw * RAD : this.car.yaw }); this.hold = { t: 0, y, agl, fix: 0 }; if (this.free) this.free.x = NaN; this.body.yaw = this.yaw; this.cut(); this.safe.length = 0; this.place(); this.self = true; this.emit('teleport', this.position); this.self = false;
  }
  /** keep the player frozen until there is ground (and, when a height was asked for, a floor) to stand on */
  updateHold(dt) {
    const h = this.hold, p = this.position, w = this.world; h.t += dt; if (!w.ready(p.x, p.z) && h.t < 20) return true; if (this.mode !== 'fly' && h.t < 4 && !this.ctx.collision.settled(p.x, p.z)) return true; if (this.mode === 'fly') { if (h.y == null) p.y = Math.max(p.y, w.ground(p.x, p.z) + h.agl); this.hold = null; return false; }
    if (h.y != null) { const f = w.floorAt(p.x, p.z, h.y, 0.6); if (h.y - f > 2.5 && h.t < 6) return true; p.y = h.y - f < 2.5 || h.y < f ? f : h.y; } else { const f = w.ground(p.x, p.z); p.y = f; const top = w.floorAt(p.x, p.z, f, 0.6); if (top > f) p.y = top; }
    if (w.wy === w.wy && p.y < w.wy) p.y = w.wy - 1.42; if (this.car) { this.car.reset({ x: p.x, y: p.y, z: p.z, yaw: this.car.yaw }); } else this.walk.enter(); this.hold = null; this.fresh = 12; return false;
  }
  /** whatever happened, nobody stays inside something solid: back to the last place that was free */
  guard() {
    const p = this.position, w = this.world, c = this.veh, y0 = p.y + (c ? 0.6 : 0.47), y1 = p.y + (c ? 1.4 : this.walk.height - 0.05), f = this.free ||= { x: NaN, y: 0, z: 0, yaw: 0 }; if (!w.within(p.x, p.z, y0, y1, c?.key)) { f.x = p.x; f.y = p.y; f.z = p.z; f.yaw = c ? c.yaw : 0; this.inside = 0; return; }
    if (++this.inside < 2 && !c) return; this.inside = 0; this.saved = (this.saved || 0) + 1;
    if (Math.hypot(f.x - p.x, f.z - p.z) < 25 && !w.within(f.x, f.z, f.y + 0.6, f.y + 1.4, c?.key)) { if (c) c.reset({ x: f.x, y: f.y, z: f.z, yaw: f.yaw }); else { p.set(f.x, f.y, f.z); this.walk.vx = this.walk.vz = 0; } f.x = NaN; } else this.unstick();
  }
  /** inside something solid (buildings that streamed in around us, bad teleport): nearest open spot */
  unstick() {
    const p = this.veh || this.position, w = this.world, r = this.veh ? 1.3 : 0.4, h = this.veh ? 1.6 : this.walk.height; let q = w.findFree(p.x, p.z, p.y, r, h, 90, false); if (!q) q = w.findFree(p.x, p.z, p.y, 0.4, h, 220, false); const x = q ? q[0] : p.x, z = q ? q[1] : p.z, y = w.floorAt(x, z, p.y, 1.2); if (this.veh) { this.car.reset({ x, y: Math.max(y, w.ground(x, z)), z, yaw: this.car.yaw }); } else { this.position.set(x, q ? y : p.y + 3, z); this.walk.enter(); } this.camera.position.distanceTo(this.position) > 12 && this.cut();
  }
  /** follow engine.setCam() from other code */
  fromCamera(quiet) {
    const c = this.camera, w = this.world; this.yaw = this.camYaw = -c.rotation.y; this.pitch = this.camPitch = c.rotation.x; if (this.passive && !quiet) return; if (this.cine.rail) { this.cine.rail = null; } const p = c.position; if (quiet) { this.position.copy(p); this.mode = 'fly'; return; }
    if (this.mode === 'fly' || this.mode === 'tour') { this.position.copy(p); this.fly.v.set(0, 0, 0); if (this.mode === 'tour') this.enterMode('fly'); this.blend = 1; } else { const agl = p.y - w.ground(p.x, p.z); if (agl > 6 && Math.abs(w.floorAt(p.x, p.z, p.y - 1.68, 0.5) - p.y + 1.68) > 2) { this.leave(); this.position.copy(p); this.fly.enter(0); this.enterMode('fly'); this.blend = 1; } else this.teleport(p.x, p.z, this.yaw * DEG, p.y - 1.68); }
  }
  save() { if (this.passive || this.cine.name === 'intro' && this.cine.rail) return; const p = this.position, m = this.mode === 'fly' ? 'fly' : 'walk'; store.set('tosim.player.last', { x: +p.x.toFixed(2), y: +p.y.toFixed(2), z: +p.z.toFixed(2), yaw: +(this.yaw * DEG % 360).toFixed(1), pitch: +(this.pitch * DEG).toFixed(1), mode: m, t: Date.now() }); }

  // ---- opening
  begin() {
    const q = this.ctx.params; if (this.passive) return; const last = store.get('tosim.player.last');
    if (q.get('cam')) { const c = this.camera; this.position.copy(c.position); this.yaw = this.camYaw = -c.rotation.y; this.pitch = this.camPitch = c.rotation.x; const g = this.world.ground(c.position.x, c.position.z), h = c.position.y - g, ty = q.get('cam').split(',')[1].trim(); this.mode = 'fly'; if (h < 3 && h > -1 && (ty.startsWith('+') || h < 2.2)) { this.mode = 'walk'; this.teleport(c.position.x, c.position.z, this.yaw * DEG); this.pitch = this.camPitch = c.rotation.x; } else this.hold = { t: 0, y: this.position.y, agl: 0 }; this.opened = true; }
    else { const ok = q.has('resume') && last && Number.isFinite(last.x + last.z + last.yaw) && inside(last.x, last.z, 60) && Date.now() - last.t < 14 * 864e5, e = ok ? last : LANDING; this.home = { x: e.x, z: e.z, yaw: e.yaw, pitch: ok ? clamp(e.pitch || 0, -40, 40) : e.pitch, y: ok ? e.y : null, mode: ok ? e.mode : 'walk', back: !!ok };
      if (calm() || q.has('nointro') || q.has('only') && !q.has('intro')) this.arrive(); else { this.position.set(e.x, 0, e.z); this.world.prefetch(e.x, e.z); this.playIntro(!!ok); } }
  }
  endPose() { const h = this.home, w = this.world; w.ready(h.x, h.z); const g = h.back && h.y != null ? Math.max(h.y, w.ground(h.x, h.z)) : w.floorAt(h.x, h.z, w.ground(h.x, h.z), 0.6); return { x: h.x, y: g + (h.mode === 'fly' ? 0 : 1.68), z: h.z, yaw: h.yaw, pitch: h.pitch || 0 }; }
  playIntro(short = false) {
    this.home ||= { ...LANDING, mode: 'walk' }; this.passive = false; const keys = (short ? dropKeys : introKeys)(this.endPose()); this.cine.play(keys, { name: 'intro', onEnd: () => this.arrive(true) }); this.cine.short = short; this.cine.from.set(...keys[0].p); this.cine.rail.at(0); const r = this.cine.rail; this.camera.position.copy(r.a); this.camera.lookAt(r.b); this.cine.fromQ.copy(this.camera.quaternion); this.cine.blend = 1; this.mode = 'intro'; this.waiting = 0; this.introT = 0; this.pace = 0.08; this.touch.mode('intro'); this.emit('mode', { mode: 'intro', prev: 'walk', toString() { return 'intro'; } }); this.emit('intro', { state: 'start', short });
  }
  arrive(soft) { const h = this.home || { ...LANDING, mode: 'walk' }; this.cine.rail = null; this.opened = true; this.mode = h.mode === 'fly' ? 'fly' : 'walk'; if (soft) this.startBlend(); this.teleport(h.x, h.z, h.yaw, h.back ? h.y : undefined); this.pitch = this.camPitch = (h.pitch || 0) * RAD; if (soft && this.mode === 'walk') this.updateHold(0); if (soft) this.blend = 0; this.place(); this.touch.mode(this.mode); this.emit('intro', { state: 'end' }); const m = this.mode; this.emit('mode', { mode: m, prev: 'intro', toString() { return m; } }); }
  stopCine() { const c = this.cine; if (!c.rail) return; c.rail = null; if (c.name === 'intro') { this.arrive(); return; } this.position.copy(this.camera.position); this.yaw = this.camYaw = c.yaw ?? this.yaw; this.pitch = this.camPitch = c.pitch ?? 0; this.fly.enter(0); }
  skipIntro() { if (this.cine.name !== 'intro' || !this.cine.rail) return; if (this.cine.short) this.arrive(); else { this.home.back = false; const e = this.endPose(), k = dropKeys(e); this.startBlend(0); this.cine.play(k, { name: 'intro', onEnd: () => this.arrive(true) }); this.cine.short = true; this.cine.blend = 1; this.introT = 0; } }

  // ---- queries
  surfaceAt(x, z, kind = 'terrain', ref = null) { if (ref?.surface) return ref.surface; if (kind !== 'terrain') return kind === 'floor' && ref?.indoor ? 'tile' : 'concrete'; return this.ctx.services.get('ground')?.classAt?.(x, z) || 'concrete'; }
  makeAvatar() { if (this.avatar) return this.avatar; const f = this.ctx.services.get('people')?.createAvatar; if (!f) return null; try { const a = f.call(this.ctx.services.get('people'), this.ctx); if (!a?.object) return null; a.object.userData.underground = true; this.ctx.scene.add(a.object); return this.avatar = a; } catch (e) { console.error('avatar', e); return null; } }

  // ---- interaction
  interact(dt) {
    const p = this.position, I = this.input; let label = null, act = null;
    if (this.mode === 'walk' && !this.glide && !this.hold && !this.body.seq) {
      this.probe ||= { x: 0, y: 0, z: 0 }; const pr = this.probe; pr.x = p.x + Math.sin(this.yaw) * 0.6; pr.y = p.y + 1; pr.z = p.z - Math.cos(this.yaw) * 0.6; const it = this.ctx.interact.nearest(pr); let c = null, cd = 2.6; for (const q of this.cars) { const d = Math.hypot(q.x - p.x, q.z - p.z) - (q.isBike ? 0.3 : 1.2); if (d < cd && Math.abs(q.y - p.y) < 2 && !this.world.crosses(p.x, p.z, q.x, q.z, p.y + 0.6, p.y + 1.5, false)) { c = q; cd = d; } }
      if (it) { label = typeof it.label === 'function' ? it.label() : it.label; act = () => it.onUse?.(this.ctx, it); } else if (c) { label = c.isBike ? 'Ride bike' : 'Drive'; act = () => this.board(c); } else { const d = this.dockNear(p); if (d) { label = 'Unlock a bike: ' + d; act = () => { this.gently = true; this.setMode('bike', { spawn: true }); this.gently = false; }; } else if ((this.tick & 7) === 0 || this.near) { this.near = this.nearTraffic(1.6); if (this.near) { label = this.near.speed > 1 ? 'Take this car' : 'Drive this car'; act = () => { this.gently = true; if (!this.takeTraffic(2.5)) this.gently = false; }; } } }
    }
    if (I.hit('use')) { if (this.mode === 'drive' || this.mode === 'bike') { const c = this.car; if (c.speed < 4.5) { c.isBike && this.returnBike(); this.setMode('walk'); const p = this.position; if (this.mode === 'walk') this.body.alight(c, [p.x, p.y, p.z]); } else this.toast('Slow down to get out', 1500); } else if (this.mode === 'ride') this.detach(false); else act?.(); label = null; }
    this.showPrompt(label, act); this.touch.use(label);
  }
  nearTraffic(r) {
    const p = this.position, T = this.ctx.services.get('roads'); let b = null, bd = r; if (!T) return null; const test = (v, d, parked) => { if (Math.abs((v.y ?? p.y) - p.y) > 2.5) return; const s = Math.sin(v.yaw), c = -Math.cos(v.yaw), dx = p.x - v.x, dz = p.z - v.z, q = Math.hypot(Math.max(0, Math.abs(dx * s + dz * c) - (d?.length || 4.6) / 2), Math.max(0, Math.abs(dz * s - dx * c) - (d?.width || 1.85) / 2)); if (q < bd && !this.world.crosses(p.x, p.z, v.x, v.z, p.y + 0.6, p.y + 1.5, false)) { bd = q; b = { v, parked, speed: v.speed || 0 }; } };
    if (T.takeVehicle) for (const q of this.scanTraffic(p.x, p.z, r + 4)) if (q.kind === 'car' && q.ref.drivable !== false) test(q.ref, q.ref.dims, false); if (T.takeParked && T.parkedNear) for (const v of T.parkedNear(p.x, p.z, r + 4)) test(v, v.D, true); return b;
  }
  showPrompt(label, act) {
    this.act = act; if (label === this.shown && (this.hudIs === !!this.ui?.prompt)) return; this.shown = label; const u = this.ui; this.hudIs = !!u?.prompt; this.unprompt?.(); this.unprompt = null;
    if (u?.prompt) { this.hud?.prompt(null); if (label) { const r = u.prompt(label, { key: 'E', onUse: () => this.act?.() }); this.unprompt = typeof r === 'function' ? r : () => u.prompt(null); } } else if (label || this.hud) (this.hud ||= new MiniHud(this.ctx.ui)).prompt(label, () => this.act?.());
  }
  dockNear(p, r = 5) { const d = this.world.wd; if (!d) return null; if ((this.tick & 7) === 1 || this.dockI === undefined) { let b = -1, bd = r * r; const a = d.dockXZ; for (let i = 0; i < a.length; i += 2) { const q = (a[i] - p.x) ** 2 + (a[i + 1] - p.z) ** 2; if (q < bd) { bd = q; b = i / 2; } } this.dockI = b; } return this.dockI < 0 ? null : d.meta.docks[this.dockI]; }
  returnBike() { const n = this.dockNear(this.position, 9); if (!n) return; const c = this.car; this.gone = c; this.toast('Bike returned: ' + n, 2600); }

  // ---- frame
  update(dt) {
    const I = this.input, ctx = this.ctx; this.time += dt; this.tick++; this.dt = dt; if (this.passive) { I.end(); return; }
    const block = !!this.ui?.blocking; if (block !== this.blocked) { this.blocked = block; I.setEnabled(!block && !this.disabled); } const zoomK = this.fovNow / this.settings.fov; I.poll(dt, Math.min(1, zoomK));
    if (this.cine.rail) { this.cinema(dt); I.end(); return; }
    if (!this.opened) { I.end(); return; }
    if (this.mode === 'walk' || this.mode === 'fly') { this.yaw += I.lookX; this.pitch = clamp(this.pitch + I.lookY, -1.52, 1.52); if (Math.abs(this.yaw) > 60) { const k = Math.round(this.yaw / (2 * Math.PI)) * 2 * Math.PI; this.yaw -= k; this.camYaw -= k; } const s = this.settings.smoothing, k = s > 0 ? 1 - Math.exp(-dt / (0.035 * s * (1 + 2 * Math.exp(-(Math.abs(this.yaw - this.camYaw) + Math.abs(this.pitch - this.camPitch)) / 0.02)))) : 1;      /* slow looking comes in single steps of the mouse and is smoothed more, fast looking follows at once */ this.camYaw += (this.yaw - this.camYaw) * k; this.camPitch += (this.pitch - this.camPitch) * k; }
    if (I.hit('camera') && this.mode !== 'drive' && this.mode !== 'fly') { this.set('third', !this.settings.third); if (this.settings.third) this.makeAvatar(); this.startBlend(0.35); this.emitCamera(); } if (I.hit('fly')) this.setMode(this.mode === 'fly' ? 'walk' : 'fly'); if (I.hit('camera') && this.mode === 'drive') { this.cam = (this.cam + 1) % CAMS.length; this.applyView(); this.startBlend(0.35); this.emitCamera(); } if (I.hit('reset') && this.car) this.recover();
    this.interact(dt); if (this.gone && this.car !== this.gone && !this.body.seq) { this.cars.splice(this.cars.indexOf(this.gone), 1); this.gone.dispose(); this.gone = null; }
    const p = this.position; if ((this.tick & 31) === 0) { this.world.prefetch(p.x, p.z); this.status(); } if (this.tick % 240 === 0) this.save(); this.prev.copy(p);
    if (this.hold) { if (this.updateHold(dt)) { this.place(); I.end(); return; } this.prev.copy(p); }
    const c = this.veh; if (c) {
      this.scanTraffic(c.x, c.z, 14); c.update(dt, I); if (this.car !== c) { I.end(); return; } p.set(c.x, c.y, c.z); this.yaw = this.camYaw = c.yaw; this.setHorn(I.horn); if (!c.isBike) this.emit('engine', { on: true, rpm: c.rpm, throttle: c.thr, speed: c.speed, gear: c.rev ? -1 : c.gear + 1, skid: c.skid, surface: c.surface, type: c.name }); this.sunk = c.sink > 1 ? (this.sunk || 0) + dt : 0; if (this.sunk > 2.2) { this.sunk = 0; this.recover(true); }
      if ((this.tick & 15) === 0 && !c.sink && !c.air) { this.safe.push(c.x, c.y, c.z, c.yaw); if (this.safe.length > 160) this.safe.splice(0, 4); } }
    else if (this.glide) this.updateGlide(dt); else if (this.body.seq) { /* body.update moves the player */ } else if (this.mode === 'walk') { this.walk.update(dt, I); this.scanTraffic(p.x, p.z, 7); if (this.nearCars.length) this.shove(p); if (this.fresh > 0) { this.fresh -= dt; if (this.fresh > 0 && (this.tick & 7) === 0 && this.world.push(p.x, p.z, 0.3, p.y + 0.5, p.y + this.walk.height) && this.world.deep) this.unstick(); } } else if (this.mode === 'fly') this.fly.update(dt, I); else if (this.mode === 'ride') this.ride.update(dt, I);
    if ((this.mode === 'walk' || this.veh) && !this.glide && !this.body.seq && !this.hold) this.guard(); this.net(); if (dt > 0 && this.mode !== 'ride') { const k = 1 / dt; this.velocity.set((p.x - this.prev.x) * k, (p.y - this.prev.y) * k, (p.z - this.prev.z) * k); if (this.velocity.lengthSq() > 4e6) this.velocity.set(0, 0, 0); }
    if (this.mode !== 'ride') this.body.update(dt, I); if (this.body.seq) this.velocity.set(0, 0, 0);
    this.beams.update(); if (this.mode !== 'ride') this.frameCamera(dt); I.end();
  }
  /** second pass, after transit moved (module 'player-late') */
  late(dt) { if (this.passive || this.cine.rail || this.mode !== 'ride' || !this.ride.o) return; this.frameCamera(dt); this.body.update(dt, this.input); }
  place() { const h = this.fovNow; this.frameCamera(0); this.fovNow = h; }
  frameCamera(dt) {
    const cam = this.camera, I = this.input, m = this.mode; this.nearHint = 0.12; let fov; const c = this.veh;
    if (c) fov = c.isBike ? c.camera(cam, dt, I) : c.camera(cam, dt, I, CAMS[this.cam]); else if (m === 'ride') fov = this.ride.camera(cam, dt); else if (m === 'fly') fov = this.fly.camera(cam, dt); else fov = this.walk.camera(cam, dt); if (I.zoom) fov = Math.min(fov, this.settings.fov * 0.3);
    if (this.blend < 1) { if (this.bp.distanceToSquared(cam.position) > 2500) this.blend = 1; else { this.blend = Math.min(1, this.blend + dt / this.blendT); const s = smoothstep(0, 1, this.blend); cam.position.lerpVectors(this.bp, cam.position, s); this.bq2 ||= new THREE.Quaternion(); this.bq2.copy(cam.quaternion); cam.quaternion.copy(this.bq).slerp(this.bq2, s); if (this.mode === 'walk' || c) { const q = cam.position; if (this.world.within(q.x, q.z, q.y - 0.05, q.y + 0.05, c?.key)) { this.blend = 1; if (c) c.isBike ? c.camera(cam, 0, I) : c.camera(cam, 0, I, CAMS[this.cam]); else this.walk.camera(cam, 0); } } } }
    this.fovNow += (fov - this.fovNow) * (1 - Math.exp(-(I.zoom || this.wasZoom ? 14 : 5.5) * dt)); this.wasZoom = I.zoom || (this.wasZoom && Math.abs(fov - this.fovNow) > 2); this.lens(cam);
  }
  lens(cam) {
    if (Math.abs(cam.fov - this.fovNow) > 0.02) { cam.fov = this.fovNow; cam.updateProjectionMatrix(); } let n = this.nearHint; const e = this.engine;
    if (this.mode === 'fly' || this.cine.rail || this.glide) { if ((this.tick % 6) === 0 || this.nr === undefined) { const w = this.world, p = cam.position, k = w._gather(this.ctx.collision.grid, p.x - 45, p.z - 45, p.x + 45, p.z + 45, w.tmp); let d = 1e9; for (let i = 0; i < k; i++) { const s = w.tmp[i], b = s.bb, dy = Math.max(s.y0 - p.y, 0, p.y - s.y1), dx = Math.max(b[0] - p.x, 0, p.x - b[2]), dz = Math.max(b[1] - p.z, 0, p.z - b[3]); d = Math.min(d, Math.hypot(dx, dy, dz)); } this.nr = d; } const g = Math.max(0, cam.position.y - this.ctx.heightAt(cam.position.x, cam.position.z)), dflt = clamp(g * 0.012, 0.12, 12); n = Math.min(dflt, Math.max(0.25, this.nr * 0.3)); } else if (this.mode === 'walk' && this.outside && cam.position.y - this.ctx.heightAt(cam.position.x, cam.position.z) > 25) n = 0.18;
    if (!this.outside && this.mode === 'walk') n = 0.07; e.nearOverride = n; cam.updateMatrixWorld();
  }
  cinema(dt) {
    const I = this.input, c = this.cine; if (c.name === 'intro') { if (!this.engine.loaded || this.wall() || (this.waiting < 6 && this.ctx.tiles.busy > 0)) { if (this.engine.loaded) this.waiting += dt; c.rate = 1; this.pace += (0.08 - this.pace) * (1 - Math.exp(-2.5 * dt)); } else { this.introT += dt; this.pace += (1 - this.pace) * (1 - Math.exp(-2.5 * dt)); } dt *= this.pace;      /* slows down for streets that are still loading and picks up again, never from one frame to the next */ if ((I.any || I.moving) && this.introT > 0.5) { this.skipIntro(); if (!c.rail) return; } }
    else if (I.moving || I.hit('fly') || I.hit('jump') || I.hit('use')) { this.stopCine(); this.enterMode('fly'); this.blend = 1; return; }
    if (c.update(dt, this.camera)) { this.position.copy(this.camera.position); this.yaw = this.camYaw = c.yaw; this.pitch = this.camPitch = c.pitch; this.fovNow += (this.settings.fov - this.fovNow) * (1 - Math.exp(-2 * dt)); this.lens(this.camera); }
  }
  /** the UI module's loading wall still covers the view */
  wall() { const w = this.wallEl === undefined ? (this.wallEl = document.getElementById('wall')) : this.wallEl; return !!w && !!this.ui && !w.hidden && !w.classList.contains('out') && this.engine.frame < 1e5; }
  /** back on the road: R key, or after ending up in the lake */
  recover(wet) { const c = this.car, s = this.safe, k = Math.max(0, s.length - (wet ? 20 : 4)); if (wet && !s.length) { const q = this.world.findFree(c.x, c.z, null, 1.4, 1.6, 400); if (q) c.reset({ x: q[0], y: this.world.ground(q[0], q[1]), z: q[1], yaw: c.yaw }); } else if (s.length) { c.reset({ x: s[k], y: s[k + 1] + 0.2, z: s[k + 2], yaw: s[k + 3] }); if (this.world.push(c.x, c.z, 1, c.y + 0.4, c.y + 1.4, 1, c.key)) this.unstick(); } if (wet) { s.length = 0; this.toast('Back on dry land'); } this.cut(); }
  /** never fall through the world */
  net() { const p = this.position, w = this.world; if (Number.isFinite(p.x + p.y + p.z + this.yaw + this.pitch)) { if (this.mode === 'walk' && !this.glide) { if (this.walk.grounded && (this.tick & 31) === 0) this.good = [p.x, p.y, p.z]; const g = w.ground(p.x, p.z); if (p.y < g - 9 && w.floorAt(p.x, p.z, p.y, 0.5) > p.y + 5) { p.y = g; this.walk.enter(); } else if (p.y < -90) { p.y = Math.max(g, 0); this.walk.enter(); } } return; } console.warn('player: bad position, reset'); const g = this.good || [LANDING.x, w.ground(LANDING.x, LANDING.z), LANDING.z]; p.set(g[0], g[1], g[2]); if (!Number.isFinite(this.yaw)) this.yaw = this.camYaw = 0; if (!Number.isFinite(this.pitch)) this.pitch = this.camPitch = 0; this.walk.enter(); this.fly.v.set(0, 0, 0); if (this.car) this.car.reset({ x: g[0], y: g[1], z: g[2], yaw: 0 }); }
  status() { const p = this.position, w = this.world; let out = true; if (this.mode === 'walk') { const f = w.floorAt(p.x, p.z, p.y, 0.45), r = w.ref; if (r?.indoor) out = false; else if (r?.outdoor) out = true; else { const g = w.ground(p.x, p.z); if (p.y < g - 2.5) out = false; else { const b = this.ctx.services.get('buildings')?.at?.(p.x, p.z); if (b && (b.y1 ?? (g + (b.height || 0))) > p.y + 2.2) out = false; } } void f; } else if (this.mode === 'ride') out = false; this.outside = out; }
}

export default async function create(ctx) {
  const P = new Player(ctx), late = { order: 90, update: (dt) => P.late(dt) }; ctx.modules.set('player-late', late);
  const api = {
    get mode() { return P.mode; }, get position() { return P.position; }, get velocity() { return P.velocity; }, get yaw() { return ((P.yaw * DEG) % 360 + 360) % 360; }, get pitch() { return P.pitch * DEG; }, get heading() { return api.yaw; }, get speedKmh() { return P.speedKmh; }, get vehicle() { return P.car; }, get inVehicle() { return !!P.veh || P.mode === 'ride'; }, get riding() { return P.mode === 'ride' ? P.ride.src : null; }, get isOutside() { return P.outside; }, get view() { return P.view; }, get swimming() { return P.mode === 'walk' && P.walk.swim; }, get grounded() { return P.mode !== 'walk' || P.walk.grounded; }, get touch() { return P.touch.on; }, get input() { return P.input; }, get altitude() { return P.camera.position.y - Math.max(0, ctx.heightAt(P.camera.position.x, P.camera.position.z)); },
    settings: P.settings, setSetting: (k, v) => P.set(k, v), setMode: (m, o) => P.setMode(m, o), teleport: (x, z, yaw, y) => P.teleport(x, z, yaw, y), attach: (o) => P.attach(o), detach: () => P.detach(true), enterVehicle: (v, p) => P.enterVehicle(v, p), exitVehicle: () => P.setMode('walk'), playIntro: () => { P.home = { ...LANDING, mode: 'walk' }; P.playIntro(false); }, skipIntro: () => P.skipIntro(), setInputEnabled: (v) => { P.disabled = !v; P.input.setEnabled(v && !P.blocked); }, look: (yaw, pitch) => { P.yaw = yaw * RAD; if (pitch != null) P.pitch = pitch * RAD; }, press: (a) => P.input.tap(a), docks: () => P.world.wd, _: P,
  };
  ctx.services.provide('player', api); await P.world.init(); P.begin();
  P.edge = new EdgeGuard(P);              // turns you back in the mist at the edge of the map
  // the start page also waits for the character, or they would pop up a second after the city; not for long, and only this once
  let met = P.passive; const until = () => { if (met || !ctx.engine.loaded) return false; until.t ||= performance.now(); if (!P.settings.third || !ctx.services.get('people') || performance.now() - until.t > 6000) met = true; else { const v = P.makeAvatar(); met = !v || v.ready; } return !met; }; ctx.tiles.holds.push(until);
  return { order, update: (dt) => { P.update(dt); P.edge.update(dt); }, get busy() { return !!P.hold && !P.passive; } };
}
export { typing };
