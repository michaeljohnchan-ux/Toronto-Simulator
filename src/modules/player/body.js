// The player's body in third person: where it stands, what it does, and getting in and out of cars, bikes and transit step by step.
import * as THREE from 'three';
import { clamp, lerp } from '../../core/util.js';
import { bikePose, mountPose, drivePose, enterPose, doorAt, cabin } from './poses.js';
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), UP = new THREE.Vector3(0, 1, 0), Zax = new THREE.Vector3(0, 0, 1);
/** on a bench: cushion at 0.47 m, feet on the floor, hands in the lap */
const SEATED = { place: [0, 0, 0, 0], sit: 1, hips: [0, 0.575, -0.06], lean: -0.12, look: [0, 0], footL: { p: [0.12, 0.09, 0.4], pitch: 0, out: 0.12 }, footR: { p: [-0.12, 0.09, 0.4], pitch: 0, out: 0.12 }, handL: { p: [0.13, 0.66, 0.2], dir: [-0.35, -0.15, 1], out: 0.2 }, handR: { p: [-0.13, 0.66, 0.2], dir: [0.35, -0.15, 1], out: 0.2 } };
export class Body {
  constructor(P) { this.P = P; this.a = null; this.seq = null; this.k = 0; this.yaw = 0; this.pose = null; this.v = new THREE.Vector3(); this.q = new THREE.Quaternion(); this.q2 = new THREE.Quaternion(); this.down = 1; this.steer = 0; }
  /** shown and following the player */
  get on() { return this.P.settings.third && !!this.P.avatar; }
  /** vehicle point in model coordinates -> world */
  world(c, x, y, z, out = this.v) { return out.set(-x, y, -z).applyQuaternion(c.obj.quaternion).add(c.obj.position); }
  local(c, x, y, z) { const v = this.v.set(x, y, z).sub(c.obj.position).applyQuaternion(this.q2.copy(c.obj.quaternion).invert()); return [-v.x, v.y, -v.z]; }

  // ---- getting in: walk to the door (or the bike's left side), then the pose sequence
  /** false when it should simply happen at once */
  board(c) {
    const P = this.P, p = P.position; if (!this.on || this.seq || c.dims.height > 2.4 && !c.isBike) return false; c.unpark(); c.r = 0; if (c.isBike) c.v = 0; else c.vx = c.vz = 0; c.apply();
    if (c.isBike) c.hipY = 0.97; const st = c.isBike ? [0.46, 0, -0.1] : cabin(c).stand, a = this.local(c, p.x, p.y, p.z), hw = c.dims.width / 2 + 0.5, hl = c.dims.length / 2 + 0.5, path = [a];
    if (a[0] < hw * 0.6) { const f = a[2] >= 0 ? hl : -hl; if (Math.abs(a[2]) < hl - 0.3) path.push([-hw, 0, f]); path.push([hw, 0, f]); } path.push(st); const s = this.seq = { kind: 'in', c, path, i: 0, u: -1, x: a[0], z: a[2], dur: c.isBike ? 1.25 : 2.5, yaw: this.yaw - this.vyaw(c), sp: 0 }; P.input.edge.clear(); return s;
  }
  /** off the bike or out of the car the player has just left (exit = [x,y,z] chosen by exitSpot) */
  alight(c, exit) {
    if (!this.on || !exit || c.isBike && !c.obj.parent || !c.isBike && c.dims.height > 2.4) return false; const e = this.local(c, ...exit); if (e[0] < 0.2 && !c.isBike) return false; const st = c.isBike ? [0.46, 0, -0.1] : cabin(c).stand, w = this.world(c, ...st), P = this.P;
    c.unpark(); if (P.world.push(w.x, w.z, 0.28, w.y + 0.5, w.y + 1.6)) { c.park(); return false; } this.seq = { kind: 'out', c, u: 1, dur: c.isBike ? 1.05 : 2.3 }; return true;
  }
  vyaw(c) { return c.yaw; }
  cancel() { const s = this.seq; if (!s) return; this.seq = null; s.c.veh?.door?.(0); if (s.kind === 'out' || this.P.car !== s.c) s.c.park(); }
  step(dt, I) {
    const s = this.seq, P = this.P, c = s.c, p = P.position, hurry = I.moving || I.throttle > 0 ? 1.7 : 1;
    if (s.kind === 'in' && s.u < 0) {       // on foot, in the vehicle's frame
      let left = 2.6 * dt; s.sp = 2.2; while (left > 0 && s.i < s.path.length - 1) { const t = s.path[s.i + 1], dx = t[0] - s.x, dz = t[2] - s.z, d = Math.hypot(dx, dz); if (d > 0.02) s.want = Math.atan2(dx, dz); if (d <= left) { s.x = t[0]; s.z = t[2]; s.i++; left -= d; } else { s.x += dx / d * left; s.z += dz / d * left; left = 0; } }
      const w = this.world(c, s.x, 0, s.z), end = s.i >= s.path.length - 1, y0 = P.world.floorAt(w.x, w.z, p.y, 0.6), face = end ? (c.isBike ? 0 : -Math.PI / 2 - 0.1) : s.want ?? 0; p.set(w.x, Math.abs(y0 - p.y) < 0.8 ? lerp(p.y, y0, 1 - Math.exp(-14 * dt)) : p.y, w.z);
      const h = c.yaw - face; this.yaw += wrap(h - this.yaw) * (1 - Math.exp(-11 * dt)); if (end) { s.sp = 0; if (Math.abs(wrap(h - this.yaw)) < 0.12) s.u = 0; } this.show(dt, p.x, p.y, p.z, this.yaw, { speed: s.sp }); return;
    }
    s.cam = c.isBike ? 0 : s.kind === 'in' ? Math.min(1, (s.cam || 0) + dt * 0.8) : Math.min(1, (s.cam ?? 1), s.u * 1.6); if (!c.isBike && s.kind === 'in' && performance.now() - I.lastLook > 900) { const k = 1 - Math.exp(-2.4 * dt); P.yaw += wrap(c.yaw + 0.62 - P.yaw) * k; P.pitch += (-0.16 - P.pitch) * k; }      // the camera swings out behind the driver's side
    s.u = clamp(s.u + (s.kind === 'in' ? 1 : -1) * dt / s.dur * hurry); const k = c.isBike ? 0 : doorAt(s.u); if (!c.isBike) { if (k > 0.02 && !s.op && s.kind === 'in' || s.op === undefined && s.kind === 'out' && k > 0.02) { s.op = true; P.emit('cardoor', { open: true, x: c.x, y: c.y + 1, z: c.z }); } if (s.op === true && k < 0.02) { s.op = false; P.emit('cardoor', { open: false, x: c.x, y: c.y + 1, z: c.z }); } c.veh.door?.(k); }
    else { c.parked = s.u < 0.35; c.lean = lerp(0, -0.09, 1); c.st *= 0.8; c.apply(); }
    const pose = c.isBike ? mountPose(c, s.u) : enterPose(c, s.u, k), w = this.world(c, pose.place[0], 0, pose.place[2]); this.vehicle(dt, c, pose, 1); const y0 = P.world.floorAt(w.x, w.z, c.y + 0.3, 0.6); p.set(w.x, Math.abs(y0 - c.y) < 0.7 ? y0 : c.y, w.z);
    if (s.kind === 'in' && s.u >= 1) { this.seq = null; P.enterVehicle(c); } else if (s.kind === 'out' && s.u <= 0) { this.seq = null; c.veh?.door?.(0); this.yaw = c.yaw - (c.isBike ? 0 : -Math.PI / 2 - 0.1); c.park(); P.walk.enter(); if (P.world.push(p.x, p.z, 0.33, p.y + 0.5, p.y + 1.7)) { const w = P.world, x = w.px, z = w.pz; if (!w.clear || w.crosses(c.x, c.z, x, z, p.y + 0.6, p.y + 1.6, false)) { const q = w.beside(c.x, c.z, c.y); p.set(q[0], q[1], q[2]); } else { p.x = x; p.z = z; } } }
  }

  // ---- every frame
  update(dt, I) {
    const P = this.P, a = P.avatar, m = P.mode; if (P.settings.third && !a && (P.tick & 31) === 0) { P.makeAvatar(); } if (!a?.ready || P.hold) this.yaw = P.yaw; if (!a) return; if (!this.on || P.cine.rail || P.hold || P.glide || !a.ready) { a.object.visible = false; if (this.seq) this.cancel(); return; }
    if (this.seq) { this.step(dt, I); a.object.visible = this.far(); return; }
    const c = P.veh; if (c) {
      const third = c.isBike || P.view === 'chase'; if (c.isBike) { const want = Math.abs(c.v) < 0.7 && !(I.throttle > 0) ? 1 : 0; this.down += (want - this.down) * (1 - Math.exp(-7 * dt)); c.stand = this.down * 0.09; this.vehicle(dt, c, bikePose(c, this.down, I.throttle), 1); } else if (third) { this.steer += ((c.steer || 0) - this.steer) * (1 - Math.exp(-10 * dt)); this.vehicle(dt, c, drivePose(c, this.steer, clamp((c.lookY || 0) * 0.4, -0.8, 0.8), I.brake, I.throttle), 1); }
      a.object.visible = third && this.far(); return;
    }
    if (m === 'ride' && P.ride.o) { this.ride(dt); a.object.visible = this.far(); return; } if (m !== 'walk') { a.object.visible = false; return; }
    const w = P.walk, p = P.position; if (w.speed > 0.3) this.yaw += wrap(Math.atan2(w.vx, -w.vz) - this.yaw) * (1 - Math.exp(-11 * dt)); this.show(dt, p.x, p.y + Math.min(0, w.stepY) * 0 + w.stepY * 0.7, p.z, this.yaw, { speed: w.speed, grounded: w.grounded, crouch: w.crouch, swim: w.swim, look: w.speed < 0.3 ? clamp(-wrap(P.camYaw - this.yaw), -1, 1) * (Math.abs(wrap(P.camYaw - this.yaw)) < 1.9 ? 1 : 0) : 0 }); a.object.visible = this.far();
  }
  /** the camera is not inside the head */
  far() { const c = this.P.camera.position, o = this.P.avatar.object.position; return Math.hypot(c.x - o.x, c.z - o.z) > 0.55 || c.y > o.y + 2.4; }
  show(dt, x, y, z, yaw, s) { const o = this.P.avatar.object; o.position.set(x, y, z); o.quaternion.setFromAxisAngle(UP, -yaw); this.k = Math.max(0, this.k - dt * 5); if (this.k > 0 && this.pose && !s.speed) { } this.P.avatar.update(dt, s); }
  vehicle(dt, c, pose, k) { const o = this.P.avatar.object; o.position.copy(c.obj.position); o.quaternion.copy(c.obj.quaternion); if (c.isBike) o.quaternion.multiply(this.q.setFromAxisAngle(Zax, c.model.lean.rotation.z)); else if (c.hv) o.position.y += c.hv; this.P.avatar.update(dt, { speed: 0, pose, k }); }
  /** standing in a streetcar, train or ferry: a hand on the strap while it moves */
  ride(dt) {
    const R = this.P.ride, o = this.P.avatar.object, m = R.o.object; o.position.copy(R.p).applyMatrix4(m.matrixWorld); this.q.setFromRotationMatrix(m.matrixWorld); const sp = Math.hypot(R.vx, R.vz), mv = R.path ? R.path.sp : sp; if (R.seat) this.ryaw = -R.seat[3]; else if (R.path) this.ryaw = R.path.yaw; else if (sp > 0.25) this.ryaw = Math.atan2(R.vx, -R.vz); else if (this.ryaw === undefined) this.ryaw = R.yaw; this.ry = (this.ry ?? this.ryaw) + wrap(this.ryaw - (this.ry ?? this.ryaw)) * (1 - Math.exp(-9 * dt)); o.quaternion.copy(this.q).multiply(this.q2.setFromAxisAngle(UP, -this.ry));
    const hold = !R.path && sp < 0.15 && R.v > 0.6 && !R.o.open && (R.o.eye || 0) > 0 ? 1 : 0; if (R.sitK > 0.02 && !R.path) { this.strap = 0; this.yaw = this.P.yaw; this.P.avatar.update(dt, { speed: 0, pose: SEATED, k: R.sitK }); return; } this.strap = (this.strap || 0) + (hold - (this.strap || 0)) * (1 - Math.exp(-5 * dt)); this.yaw = this.P.yaw; this.P.avatar.update(dt, { speed: mv, pose: this.strap > 0.01 ? { handR: { p: [-0.26, 1.9, 0.1], dir: [0, 1, 0.15], w: this.strap, out: 0.3 } } : null, k: 1 });
  }
}
