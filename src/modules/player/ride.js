// Passenger mode: the player is locked to a moving object (streetcar, ferry, GO train, elevator...) and can look and walk around inside it.
import * as THREE from 'three';
import { clamp } from '../../core/util.js';
export class Ride {
  constructor(P) { this.P = P; this.o = null; this.p = new THREE.Vector3(); this.last = new THREE.Vector3(); this.w = new THREE.Vector3(); this.q = new THREE.Quaternion(); this.ql = new THREE.Quaternion(); this.e = new THREE.Euler(0, 0, 0, 'YXZ'); this.v = 0; this.phase = 0; }
  /** target: Object3D, or {object, seat:[x,y,z] standing spot (feet, object space), yaw deg relative to the vehicle's front (-Z), bounds:[x0,z0,x1,z1] walkable area,
   *  name, eye:1.68, canExit():bool, exitMessage, exit():[x,y,z], onExit()} */
  enter(t) {
    const o = this.o = t.isObject3D ? { object: t } : { ...t, object: t.object || t.object3d || t.group || t.mesh }; if (!o.object?.isObject3D) { this.o = null; return false; } const s = o.seat || o.object.userData?.seat; s ? (Array.isArray(s) ? this.p.fromArray(s) : this.p.copy(s)) : this.p.set(0, 1, 0);
    this.yaw = (o.yaw || 0) * Math.PI / 180; this.pitch = 0; this.vx = this.vz = 0; this.src = t; o.object.updateWorldMatrix(true, false); this.last.setFromMatrixPosition(o.object.matrixWorld); this.v = 0; this.bob = 0; return true;
  }
  update(dt, I) {
    const o = this.o; if (!o) return; if (!o.object.parent && !o.detachedOk) { this.P.detach(); return; }
    this.yaw += I.lookX; this.pitch = clamp(this.pitch + I.lookY, -1.5, 1.5); const b = o.bounds, s = Math.sin(this.yaw), c = Math.cos(this.yaw), S = b ? (I.run ? 2.6 : 1.4) : 0, k = 1 - Math.exp(-9 * dt); this.vx += ((c * I.mx + s * I.mz) * S - this.vx) * k; this.vz += ((s * I.mx - c * I.mz) * S - this.vz) * k;
    if (b) { this.p.x = clamp(this.p.x + this.vx * dt, b[0], b[2]); this.p.z = clamp(this.p.z + this.vz * dt, b[1], b[3]); const f = o.floorAt?.(this.p.x, this.p.z); if (Number.isFinite(f)) this.p.y += (f - this.p.y) * k; } this.phase += Math.hypot(this.vx, this.vz) * dt / 0.75;
  }
  /** runs after the vehicle modules so the cabin does not swim */
  camera(cam, dt) {
    const o = this.o, P = this.P; o.object.updateWorldMatrix(true, false); const m = o.object.matrixWorld; this.w.setFromMatrixPosition(m); if (dt > 0) { const d = Math.hypot(this.w.x - this.last.x, this.w.z - this.last.z) / dt; if (d < 120) this.v += (d - this.v) * (1 - Math.exp(-5 * dt)); this.last.copy(this.w); }
    P.position.copy(this.p).applyMatrix4(m); this.w.copy(this.p); this.w.y += (o.eye ?? 1.68) + (P.settings.headBob ? Math.abs(Math.sin(this.phase * Math.PI)) * 0.02 * clamp(Math.hypot(this.vx, this.vz)) : 0); cam.position.copy(this.w.applyMatrix4(m));
    this.q.setFromRotationMatrix(m); this.e.set(this.pitch, -this.yaw, 0); cam.quaternion.copy(this.q).multiply(this.ql.setFromEuler(this.e)); this.e.setFromQuaternion(cam.quaternion); P.yaw = P.camYaw = -this.e.y; P.pitch = P.camPitch = this.e.x; P.nearHint = 0.06; return P.settings.fov;
  }
  exitSpot() { const o = this.o, P = this.P, e = o.exit?.(); if (e) return Array.isArray(e) ? e : [e.x, e.y, e.z]; const m = o.object.matrixWorld, y0 = P.position.y; for (const d of [2.6, -2.6, 4.5, -4.5]) { this.w.set(this.p.x + d, this.p.y, this.p.z).applyMatrix4(m); const y = P.world.floorAt(this.w.x, this.w.z, y0, 0.6); if (!(P.world.wy > y) && !P.world.blocked(this.w.x, this.w.z, 0.4, y + 0.45, y + 1.75)) return [this.w.x, y, this.w.z]; } const q = P.world.findFree(P.position.x, P.position.z, null, 0.4, 1.8, 80) || [P.position.x, P.position.z]; return [q[0], P.world.floorAt(q[0], q[1], y0 + 2, 1), q[1]]; }
}
