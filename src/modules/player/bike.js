// Bike Share bicycle: model, balance/lean physics and rider's-eye camera.
import * as THREE from 'three';
import { MeshBuilder } from '../../core/meshbuilder.js';
import { clamp, lerp } from '../../core/util.js';
const G = 9.81, WR = 0.33, WB = 1.12;

let mats = null;
function materials(ctx) {
  if (mats) return mats; const M = (o) => ctx.materials.register(new THREE.MeshStandardMaterial(o));
  return mats = { frame: M({ color: 0x24282c, roughness: 0.38, metalness: 0.35 }), accent: M({ color: 0x7ab829, roughness: 0.4, metalness: 0.1 }), white: M({ color: 0xe8eae8, roughness: 0.45 }), tyre: M({ color: 0x121314, roughness: 0.92 }), metal: M({ color: 0xaeb4b8, roughness: 0.3, metalness: 0.95 }), grip: M({ color: 0x0d0e0f, roughness: 0.85 }), light: M({ color: 0xffffff, roughness: 0.2, emissive: 0xfff3dd, emissiveIntensity: 0 }), tail: M({ color: 0x8a0d0d, roughness: 0.3, emissive: 0xff1a0a, emissiveIntensity: 0 }) };
}
function wheelGeo(b) {
  b.add('tyre', new THREE.TorusGeometry(WR - 0.022, 0.024, 10, 48).rotateY(Math.PI / 2)); b.add('metal', new THREE.TorusGeometry(WR - 0.052, 0.011, 6, 48).rotateY(Math.PI / 2)); b.add('metal', new THREE.CylinderGeometry(0.036, 0.036, 0.1, 14).rotateZ(Math.PI / 2));
  for (let i = 0; i < 28; i++) { const a = i / 28 * Math.PI * 2, o = (i % 4 < 2 ? 1 : -1) * 0.42, s = i % 2 ? 0.03 : -0.03; b.beam('metal', [s, Math.cos(a + o) * 0.034, Math.sin(a + o) * 0.034], [0, Math.cos(a) * (WR - 0.055), Math.sin(a) * (WR - 0.055)], 0.0028, 0.0028, 3); }
}
const fender = (b, k, a0, a1, w, cy, cz) => { const n = 16, r = WR + 0.028, p = (i, x) => { const a = lerp(a0, a1, i / n); return [x, cy + Math.sin(a) * r, cz - Math.cos(a) * r]; }; for (let i = 0; i < n; i++) { const A = p(i, -w), B = p(i, w), C = p(i + 1, w), D = p(i + 1, -w); b.quad(k, A, B, C, D); b.quad(k, D, C, B, A); } };
/** -Z forward, origin on the ground midway between the wheels */
export function createBike(ctx) {
  const M = materials(ctx), object = new THREE.Group(), lean = new THREE.Group(); object.add(lean); object.rotation.order = 'YXZ'; const f = -WB / 2, r = WB / 2; let b = new MeshBuilder();
  const bb = [0, 0.29, 0.1], head = [0, 0.86, f + 0.2], headLo = [0, 0.66, f + 0.13], seat = [0, 0.78, r - 0.32], hub = [0, WR, r];
  b.beam('frame', headLo, bb, 0.062, 0.062, 12).beam('frame', [0, 0.74, f + 0.16], [0, 0.42, 0.04], 0.05, 0.05, 12).beam('frame', headLo, head, 0.05, 0.05, 12).beam('frame', bb, seat, 0.042, 0.042, 12).beam('metal', seat, [0, 0.91, r - 0.27], 0.028, 0.028, 10);
  for (const s of [-1, 1]) { b.beam('frame', [s * 0.045, 0.29, 0.13], [s * 0.065, WR, r], 0.022, 0.022, 8).beam('frame', [s * 0.03, 0.72, r - 0.34], [s * 0.065, WR, r], 0.02, 0.02, 8); }
  fender(b, 'accent', 0.35, 3.0, 0.034, WR, r); b.add('grip', new THREE.SphereGeometry(0.5, 20, 12).scale(0.2, 0.085, 0.27), new THREE.Matrix4().makeTranslation(0, 0.93, r - 0.27)); b.add('frame', new THREE.CylinderGeometry(0.1, 0.1, 0.022, 28).rotateZ(Math.PI / 2), new THREE.Matrix4().makeTranslation(0.075, 0.29, 0.1)); b.box('white', 0.082, 0.24, 0.32, 0.016, 0.1, 0.5); b.box('tail', 0, 0.62, r + 0.29, 0.06, 0.04, 0.02).box('frame', 0, 0.5, r - 0.13, 0.05, 0.12, 0.05);
  lean.add(b.build(M)); object.userData.lean = lean;
  const steer = new THREE.Group(); steer.position.set(0, 0, f); lean.add(steer); b = new MeshBuilder();
  for (const s of [-1, 1]) b.beam('frame', [s * 0.052, WR, 0], [s * 0.04, 0.68, 0.13], 0.026, 0.026, 10); b.beam('frame', [-0.052, 0.68, 0.13], [0.052, 0.68, 0.13], 0.034, 0.034, 8).beam('metal', [0, 0.68, 0.13], [0, 1.06, 0.24], 0.032, 0.032, 12); fender(b, 'accent', 0.5, 2.7, 0.034, WR, 0);
  b.beam('frame', [-0.1, 1.07, 0.235], [0.1, 1.07, 0.235], 0.028, 0.028, 10); for (const s of [-1, 1]) b.beam('frame', [s * 0.1, 1.07, 0.235], [s * 0.22, 1.13, 0.27], 0.026, 0.026, 10).beam('frame', [s * 0.22, 1.13, 0.27], [s * 0.3, 1.12, 0.36], 0.026, 0.026, 10).beam('grip', [s * 0.3, 1.12, 0.36], [s * 0.325, 1.11, 0.49], 0.036, 0.036, 12).beam('metal', [s * 0.28, 1.1, 0.29], [s * 0.36, 1.09, 0.4], 0.01, 0.01, 6);
  b.box('grip', 0, 1.085, 0.21, 0.07, 0.03, 0.05); b.add('metal', new THREE.SphereGeometry(0.026, 12, 8), new THREE.Matrix4().makeTranslation(-0.16, 1.13, 0.25));
  // front rack: curved open basket with a shield, headlight below
  const Z = -0.02, y0 = 0.82, y1 = 1.03; b.box('frame', 0, y0, Z, 0.36, 0.018, 0.26); for (const s of [-1, 1]) { b.beam('frame', [s * 0.18, y0, Z + 0.13], [s * 0.21, y1, Z + 0.15], 0.018, 0.018, 8).beam('frame', [s * 0.18, y0, Z - 0.13], [s * 0.21, y1, Z - 0.17], 0.018, 0.018, 8).beam('frame', [s * 0.21, y1, Z + 0.15], [s * 0.21, y1, Z - 0.17], 0.018, 0.018, 8); } b.beam('frame', [-0.21, y1, Z - 0.17], [0.21, y1, Z - 0.17], 0.018, 0.018, 8); b.quad('white', [-0.19, y0 + 0.01, Z - 0.137], [0.19, y0 + 0.01, Z - 0.137], [0.205, y1 - 0.02, Z - 0.17], [-0.205, y1 - 0.02, Z - 0.17]).quad('white', [0.19, y0 + 0.01, Z - 0.14], [-0.19, y0 + 0.01, Z - 0.14], [-0.205, y1 - 0.02, Z - 0.173], [0.205, y1 - 0.02, Z - 0.173]); for (let i = -3; i < 4; i++) b.beam('frame', [i * 0.05, y0 + 0.012, Z - 0.13], [i * 0.05, y0 + 0.012, Z + 0.13], 0.007, 0.007, 5);
  b.box('light', 0, 0.75, Z - 0.13, 0.07, 0.045, 0.03); steer.add(b.build(M));
  b = new MeshBuilder(); wheelGeo(b); const w1 = b.build(M), w2 = w1.clone(); w1.position.y = WR; steer.add(w1); w2.position.set(0, WR, r); lean.add(w2);
  const crank = new THREE.Group(); crank.position.set(0, 0.29, 0.1); b = new MeshBuilder(); for (const s of [-1, 1]) b.beam('metal', [s * 0.1, 0, 0], [s * 0.115, s * 0.165, 0], 0.022, 0.014).box('grip', s * 0.16, s * 0.165 - 0.012, 0, 0.09, 0.024, 0.075); crank.add(b.build(M)); lean.add(crank);
  object.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return { object, lean, steer, wheels: [w1, w2], crank, dims: { length: 1.78, width: 0.62, height: 1.13, wheelbase: WB, track: 0.05, wheelRadius: WR, cgHeight: 1 }, mats: M, dispose() { object.traverse(o => o.geometry?.dispose()); object.removeFromParent(); } };
}

export class Bike {
  constructor(P, model, pose, opt = {}) { this.P = P; this.w = P.world; this.model = model; this.obj = model.object; this.dims = model.dims; this.isBike = true; this.name = opt.name || 'bicycle'; this.key = 'player:bike' + (Bike.n = (Bike.n || 0) + 1); this.reset(pose); }
  reset({ x, y, z, yaw }) { this.x = x; this.z = z; this.yaw = yaw; this.v = 0; this.lean = 0; this.leanV = 0; this.r = 0; this.st = 0; this.dist = 0; this.ped = 0; this.air = false; this.vy = 0; this.pT = 0; this.stepY = 0; this.lookY = this.lookP = 0; this.y = this.w.floorAt(x, z, y, 0.6); this.skid = 0; this.apply(); }
  get speed() { return Math.abs(this.v); }
  get vx() { return Math.sin(this.yaw) * this.v; }
  get vz() { return -Math.cos(this.yaw) * this.v; }
  get vf() { return this.v; }
  update(dt, I) {
    const P = this.P, env = P.ctx.env, surf = this.surface = P.surfaceAt(this.x, this.z, this.w.kind, this.w.ref), mu = lerp(lerp(0.85, 0.6, clamp(env.wet)), 0.3, clamp(env.snow)); const loose = surf === 'grass' || surf === 'sand' || surf === 'dirt', thr = I ? I.throttle : 0, brk = I ? Math.max(I.brake, I.hand ? 1 : 0) : 1, top = (I?.run ? 11.2 : 7.2) * (loose ? 0.7 : 1);
    let a = 0; if (thr > 0 && this.v < top) a += thr * (I.run ? 2.4 : 1.7) * clamp((top - this.v) / 2.5); if (brk > 0) { if (this.v > 0.15) a -= brk * Math.min(5.5, mu * G * 0.75); else if (I && I.brake > 0) a -= clamp((this.v + 1.1) * 3, 0, 1.5); } a -= (0.045 + (loose ? 0.6 : 0) + 0.0038 * this.v * Math.abs(this.v)) * Math.sign(this.v) * clamp(Math.abs(this.v) * 4); if (!this.air) a -= G * Math.sin(this.pT) * (Math.abs(this.v) < 0.3 && !thr ? 0 : 0.8);
    this.v += a * dt; if (!thr && !(I?.brake > 0) && Math.abs(this.v) < 0.12) this.v = 0; if (brk > 0 && !(I?.brake > 0 && this.v <= 0.15)) this.v = Math.max(0, this.v);
    // steering: handlebar at walking pace, lean once rolling
    const sp = Math.abs(this.v), want = I ? I.steer : 0, latMax = Math.min(mu * 0.62 * G, 4.6), rMax = Math.min(2.2, sp < 0.3 ? 0 : Math.min(sp * Math.tan(0.75) / WB, latMax / Math.max(sp, 0.5))), rT = want * rMax * (this.v < 0 ? -1 : 1); this.r += (rT - this.r) * (1 - Math.exp(-(sp > 3 ? 4.2 : 7) * dt)); this.yaw += this.r * dt; const lt = Math.atan(this.r * this.v / G), q = Math.min(dt, 0.033); this.leanV += ((lt - this.lean) * 70 - this.leanV * 12) * q; this.lean += this.leanV * q; const s0 = Math.atan(this.r * WB / Math.max(1, sp)) + (sp < 1.5 ? want * 0.35 * (1 - sp / 1.5) : 0) + (sp > 0.4 ? Math.sin(this.dist * 1.35) * 0.018 * clamp(2.6 / sp, 0, 1) : 0); this.st += (s0 - this.st) * (1 - Math.exp(-12 * dt));
    const n = clamp(Math.ceil(sp * dt / 0.12), 1, 40), h = dt / n; for (let i = 0; i < n; i++) this.step(h);
    if (thr > 0 && !this.air) this.ped += dt * clamp(this.v * 1.15, 1.5, 9.5); const L = env.lightsOn && !!I; if (L !== this.lit) { this.lit = L; this.model.mats.light.emissiveIntensity = L ? 14 : 0; this.model.mats.tail.emissiveIntensity = L ? 6 : 0; P.beams?.set(this, L ? 1 : 0); }
    this.stepY *= Math.exp(-14 * dt); this.rpm = this.ped; this.apply();
  }
  step(h) {
    const w = this.w, s = Math.sin(this.yaw), c = -Math.cos(this.yaw), ox = this.x, oz = this.z; let x = ox + s * this.v * h, z = oz + c * this.v * h; if (!w.ready(x, z)) { this.v *= 0.9; return; }
    for (const o of [0.55, -0.45]) if (w.push(x + s * o, z + c * o, 0.28, this.y + 0.32, this.y + 1.7, 3, this.key)) { if (w.deep && w.depth > 2) { this.P.unstick(); return; } x = w.px - s * o; z = w.pz - c * o; const vn = (s * w.nx + c * w.nz) * this.v; if (vn < 0) { if (vn < -3) this.P.emit('crash', { speed: -vn, x, y: this.y, z, bike: true }); const side = s * w.nz - c * w.nx; this.yaw += clamp(side * 0.9, -0.5, 0.5) * h * 6 * clamp(Math.abs(this.v)); this.v *= 1 - Math.min(1, -vn / Math.max(0.01, Math.abs(this.v))) * 0.92; } }
    if ((x !== ox || z !== oz) && w.crosses(ox, oz, x, z, this.y + 0.32, this.y + 1.7) && !w.within(ox, oz, this.y + 0.32, this.y + 1.7)) { x = ox; z = oz; this.v *= 0.3; }
    this.x = x; this.z = z; this.dist += this.v * h; const f = w.floorAt(x + s * 0.56, z + c * 0.56, this.y, 0.35), g = w.floorAt(x - s * 0.56, z - c * 0.56, this.y, 0.35), t = (f + g) / 2; this.sink = w.wy === w.wy && t < w.wy - 0.5 ? 4 : 0;
    this.vy -= G * h; let y = this.y + this.vy * h; if (this.sink) { this.v *= Math.exp(-3 * h); y = Math.max(y, w.wy - 0.9); } if (y <= t + (this.air ? 0 : 0.14)) { if (this.air && this.vy < -2) this.P.emit('land', { speed: -this.vy, bike: true, x, y: t, z }); y = t; this.vy = this.v * Math.sin(this.pT); this.air = false; } else this.air = !this.sink; const slope = Math.sin(this.pT) * this.v * h; this.stepY = clamp(this.stepY - clamp(y - this.y - slope, -0.4, 0.4), -0.4, 0.4); this.y = y; if (!this.air) this.pT += (clamp(Math.atan2(f - g, WB), -0.6, 0.6) - this.pT) * (1 - Math.exp(-16 * h));
  }
  apply() { const o = this.obj, m = this.model; o.position.set(this.x, this.y + this.stepY * 0.6, this.z); o.rotation.set(this.pT, -this.yaw, 0); m.lean.rotation.z = this.parked ? 0.12 : -this.lean + (this.stand || 0); m.steer.rotation.y = this.parked ? 0.3 : -this.st; m.wheels[0].rotation.x = m.wheels[1].rotation.x = -this.dist / WR; m.crank.rotation.x = -this.ped; o.updateMatrixWorld(true); }
  /** behind and above the rider, easing round the corners after the bike */
  follow(cam, dt, I) {
    const P = this.P, S = P.settings, W = P.world, sp = Math.abs(this.v); this.lookY += I.lookX; this.lookP = clamp(this.lookP + I.lookY, -1.1, 0.7); if (sp > 1.5 && !I.dragging && !I.touch.looking && performance.now() - I.lastLook > 1600) { const k = Math.exp(-2.2 * dt); this.lookY *= k; this.lookP *= k; } this.lookY = Math.atan2(Math.sin(this.lookY), Math.cos(this.lookY));
    if (this.camYaw === undefined) this.camYaw = this.yaw; const d = this.yaw - this.camYaw; this.camYaw += Math.atan2(Math.sin(d), Math.cos(d)) * (1 - Math.exp(-(2.6 + sp * 0.12) * dt)); const y = this.camYaw + this.lookY, el = clamp(0.16 - this.lookP * 0.9 - this.pT * 0.6, -0.12, 1.3), D = 3.7 + clamp(sp / 11) * 1.1, H = 1.45, py = this.y + this.stepY + H, ce = Math.cos(el), dx = -Math.sin(y) * ce, dy = Math.sin(el), dz = Math.cos(y) * ce;
    const m = clamp(W.raycast(this.x, py, this.z, dx, dy, dz, D + 0.35, this.key, 1) - 0.35, 0.7, D); this.arm = this.arm === undefined || m < this.arm ? m : this.arm + (m - this.arm) * (1 - Math.exp(-3 * dt)); const ey = this.ey ||= { x: 0, y: 0, z: 0 }; ey.x = this.x + dx * this.arm; ey.y = py + dy * this.arm; ey.z = this.z + dz * this.arm; W.eye(ey); const X = ey.x, Z = ey.z, Y = Math.max(py + dy * this.arm, W.floorAt(X, Z, py + dy * this.arm, 0.5) + 0.35), lx = this.x + Math.sin(y) * 2.2 - X, ly = this.y + this.stepY + H - 0.05 - Y, lz = this.z - Math.cos(y) * 2.2 - Z;
    cam.position.set(X, Y, Z); cam.rotation.set(Math.atan2(ly, Math.hypot(lx, lz)), -Math.atan2(lx, -lz), S.motionFx ? -this.lean * 0.12 : 0); P.nearHint = 0.12; return S.fov + (S.motionFx ? clamp((sp - 4) / 9) * 9 : 0);
  }
  camera(cam, dt, I) {
    if (this.P.body.on) return this.follow(cam, dt, I);
    const P = this.P, S = P.settings, sp = Math.abs(this.v); this.lookY = clamp(this.lookY + I.lookX, -2.4, 2.4); this.lookP = clamp(this.lookP + I.lookY, -1.2, 1.2); if (sp > 1.5 && !I.dragging && !I.touch.looking && performance.now() - I.lastLook > 1600) { const k = Math.exp(-2 * dt); this.lookY *= k; this.lookP *= k; }
    const s = Math.sin(this.yaw), c = -Math.cos(this.yaw), bob = S.headBob && I.throttle > 0 ? Math.sin(this.ped) * 0.012 * S.bobAmount : 0, e = 1.6, l = Math.sin(this.lean) * e, back = -0.2 - Math.max(0, Math.abs(this.lookY) - 1.2) * 0.1; cam.position.set(this.x - s * -back * 1 - c * (l + bob), this.y + this.stepY + Math.cos(this.lean) * e + Math.abs(bob) * 0.6, this.z - c * -back + s * (l + bob));
    cam.rotation.set(this.lookP - 0.2 + this.pT * 0.5, -(this.yaw + this.lookY + (S.motionFx ? this.r * 0.12 : 0)), S.motionFx ? -this.lean * 0.45 : 0); P.nearHint = 0.08; return S.fov + (S.motionFx ? clamp((sp - 4) / 9) * 9 : 0);
  }
  park() { this.v = 0; this.lean = 0; this.st = 0; this.parked = true; this.lit = undefined; this.model.mats.light.emissiveIntensity = this.model.mats.tail.emissiveIntensity = 0; this.P.beams?.set(this, 0); this.apply(); }
  unpark() { this.parked = false; }
  exitSpot() { const s = Math.sin(this.yaw), c = -Math.cos(this.yaw), w = this.w; for (const r of [-0.75, 0.75, 0]) { const x = this.x - c * r, z = this.z + s * r, y = w.floorAt(x, z, this.y, 0.6); if (Math.abs(y - this.y) < 1 && !w.blocked(x, z, 0.33, y + 0.45, y + 1.75) && !w.crosses(this.x, this.z, x, z, y + 0.6, y + 1.6, false)) return [x, y, z]; } return w.beside(this.x, this.z, this.y); }
  dispose() { this.model.dispose(); }
}
