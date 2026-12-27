// Passenger mode: the player is locked to a moving object (streetcar, ferry, GO train, elevator...) and can look and walk around inside it.
import * as THREE from 'three';
import { clamp } from '../../core/util.js';
export class Ride {
  constructor(P) { this.P = P; this.o = null; this.p = new THREE.Vector3(); this.last = new THREE.Vector3(); this.w = new THREE.Vector3(); this.q = new THREE.Quaternion(); this.ql = new THREE.Quaternion(); this.e = new THREE.Euler(0, 0, 0, 'YXZ'); this.v = 0; this.phase = 0; }
  /** target: Object3D, or {object, seat:[x,y,z] standing spot (feet, object space), yaw deg relative to the vehicle's front (-Z), bounds:[x0,z0,x1,z1] walkable area,
   *  name, eye:1.68, canExit():bool, exitMessage, exit():[x,y,z], onExit()} */
  enter(t) {
    const o = this.o = t.isObject3D ? { object: t } : { ...t, object: t.object || t.object3d || t.group || t.mesh }; if (!o.object?.isObject3D) { this.o = null; return false; } const s = o.seat || o.object.userData?.seat; s ? (Array.isArray(s) ? this.p.fromArray(s) : this.p.copy(s)) : this.p.set(0, 1, 0);
    this.yaw = (o.yaw || 0) * Math.PI / 180; this.pitch = 0; this.vx = this.vz = 0; this.src = t; o.object.updateWorldMatrix(true, false); this.last.setFromMatrixPosition(o.object.matrixWorld); this.v = 0; this.bob = 0; this.path = null; this.seat = null; this.sitK = 0; this.arm = undefined; const B = this.P.body; B.ry = B.ryaw = undefined;
    if (B.on) { const inv = this.inv ||= new THREE.Matrix4(), b = o.bounds; inv.copy(o.object.matrixWorld).invert(); const a = this.P.position.clone().applyMatrix4(inv), seat = this.p.clone();
      const near = Math.sign(a.x) || 1; this.p.x = near * 0.01;      // the door on the side the player stands on
      if (o.door && b) { const D = o.door(a.z, near); if (D) { this.p.z = D[1]; seat.z = clamp(D[1] + (D[1] > seat.z ? -1.5 : 1.5), b[1], b[3]); } }
      const d = this.outside(inv); if (a.distanceTo(seat) < 45 && Math.abs(a.y - seat.y) < 3) {      // the camera turns towards the door and follows through it, then looks along the car
        const e = o.object.matrixWorld.elements, way = d && d.distanceTo(a) < 40 ? this.doorway(d).reverse() : null, yaw = this.yaw; this.yaw = Math.atan2(Math.sin(this.P.yaw - Math.atan2(-e[8], e[10])), Math.cos(this.P.yaw - Math.atan2(-e[8], e[10]))); this.pitch = clamp(this.P.pitch, -0.3, 0.2);
        const k = way ? Math.sign(d.x) : near, round = []; if (way && b && a.x * k < Math.abs(d.x) - 0.9) { const w = Math.abs(d.x) + 0.3, f = b[1] - 2.4, r = b[3] + 2.4; if (a.z > f + 0.6 && a.z < r - 0.6) { const z = a.z - f < r - a.z ? f : r; round.push(new THREE.Vector3(-k * w, a.y, z)); round.push(new THREE.Vector3(k * w, a.y, z)); } else round.push(new THREE.Vector3(k * w, a.y, a.z)); }      // round the end of the vehicle, never through it
        this.go([a, ...round, ...(way ? [d, ...way] : []), seat]); if (way) { this.path.turn = -k * Math.PI / 2; this.path.then = [2 + round.length + way.length, yaw]; } } else this.p.copy(seat); }
    return true;
  }
  /** walk along points in the vehicle's frame (boarding, getting off) */
  go(pts, done) { let len = 0; for (let i = 1; i < pts.length; i++) len += pts[i].distanceTo(pts[i - 1]); this.path = { pts, i: 0, done, sp: clamp(len / 2.2, 1.9, 5), yaw: this.yaw }; this.p.copy(pts[0]); }
  /** step out through the door, then call done; false when there is nothing to show */
  leave(done) { const o = this.o; if (!this.P.body.on || this.path || !o) return false; const inv = this.inv ||= new THREE.Matrix4(); o.object.updateWorldMatrix(true, false); inv.copy(o.object.matrixWorld).invert(); const d = this.outside(inv); if (!d || d.distanceTo(this.p) > 40) return false; o.holdDoors?.(5); const up = this.seat ? [this.aisle()] : []; this.seat = null; this.go([this.p.clone(), ...up, ...this.doorway(d), d], done); const k = Math.sign(d.x) || 1, fwd = Math.cos(this.yaw) >= 0; this.path.turn = fwd ? -0.22 * k : Math.PI + 0.22 * k; return true; }
  outside(inv) { const e = this.o.exit?.(); return e ? (Array.isArray(e) ? new THREE.Vector3(...e) : new THREE.Vector3(e.x, e.y, e.z)).applyMatrix4(inv) : null; }
  /** the place in the aisle beside the seat */
  aisle() { const b = this.o.bounds, x = b ? clamp(this.p.x, b[0], b[2]) * 0.8 : this.p.x; return new THREE.Vector3(x, this.p.y, b ? clamp(this.p.z, b[1], b[3]) : this.p.z); }
  /** down on the nearest seat, or up again */
  sit() {
    if (this.seat) { const a = this.aisle(); this.seat = null; this.go([this.p.clone(), a]); this.path.sp = 1.3; return true; } const L = this.o.seats?.(); if (!L?.length) return false; let b = null, bd = 1.9; for (const s of L) { const d = Math.hypot(s[0] - this.p.x, (s[2] - this.p.z)) + (Math.sin(this.yaw) * (s[0] - this.p.x) > 0 ? 0 : 0.15); if (d < bd) { bd = d; b = s; } }
    if (!b) { this.P.toast('No seat within reach', 1500); return false; } const w = Math.max(this.o.bounds?.[0] ?? -9, Math.min(this.o.bounds?.[2] ?? 9, b[0])) * 0.8; this.go([this.p.clone(), new THREE.Vector3(w, this.p.y, b[2]), new THREE.Vector3(b[0], this.p.y, b[2])], () => { this.seat = b; this.vx = this.vz = 0; }); this.path.sp = 1.5; return true;
  }
  /** from the aisle to the sill of the door that leads to the spot d */
  doorway(d) { const D = this.o.door?.(d.z, Math.sign(d.x)), s = Math.sign(d.x), z = D ? D[1] : d.z, x = Math.min(Math.abs(d.x), 0.35); return [new THREE.Vector3(s * x, this.p.y, z), ...(D ? [new THREE.Vector3(s * Math.min(Math.abs(D[0]), Math.abs(d.x)), this.p.y, z), ...(Math.abs(d.x) > Math.abs(D[0]) + 0.4 ? [new THREE.Vector3(s * (Math.abs(D[0]) + 0.34), d.y, z)] : [])] : [])]; }
  walkPath(dt) {
    const w = this.path; let left = w.sp * dt; while (left > 0 && w.i < w.pts.length - 1) { const t = w.pts[w.i + 1], d = t.distanceTo(this.p); if (d > 0.03) { w.yaw = Math.atan2(t.x - this.p.x, -(t.z - this.p.z)); } if (d <= left) { this.p.copy(t); w.i++; left -= d; } else { this.p.lerp(t, left / d); left = 0; } }
    if (w.i >= w.pts.length - 1) { this.path = null; w.done?.(); }
  }
  update(dt, I) {
    if (this.path) { this.yaw += I.lookX; this.pitch = clamp(this.pitch + I.lookY, -1.5, 1.5); this.vx = this.vz = 0; const w = this.path; if (w.then && w.i >= w.then[0] - 1) { w.turn = w.then[1]; w.then = null; } if (this.path.turn !== undefined) { const d = this.path.turn - this.yaw; this.yaw += Math.atan2(Math.sin(d), Math.cos(d)) * (1 - Math.exp(-5 * dt)); this.pitch -= this.pitch * (1 - Math.exp(-3 * dt)); }      // look along the vehicle, so that the camera comes out beside it
      this.walkPath(dt); return; }
    const o = this.o; if (!o) return; if (I.hit('crouch') && (this.seat || o.seats) && this.P.body.on) { this.sit(); if (this.path) return; }
    if (this.seat) { if (Math.abs(I.mx) + Math.abs(I.mz) > 0.5 && this.sitK > 0.9) { this.sit(); return; } this.vx = this.vz = 0; this.yaw += I.lookX; this.pitch = clamp(this.pitch + I.lookY, -1.5, 1.5); return; } if (!o.object.parent && !o.detachedOk) { this.P.detach(); return; }
    this.yaw += I.lookX; this.pitch = clamp(this.pitch + I.lookY, -1.5, 1.5); const b = o.bounds, s = Math.sin(this.yaw), c = Math.cos(this.yaw), S = b ? (I.run ? 2.6 : 1.4) : 0, k = 1 - Math.exp(-9 * dt); this.vx += ((c * I.mx + s * I.mz) * S - this.vx) * k; this.vz += ((s * I.mx - c * I.mz) * S - this.vz) * k;
    if (b) { this.p.x = clamp(this.p.x + this.vx * dt, b[0], b[2]); this.p.z = clamp(this.p.z + this.vz * dt, b[1], b[3]); const f = o.floorAt?.(this.p.x, this.p.z); if (Number.isFinite(f)) this.p.y += (f - this.p.y) * k; } this.phase += Math.hypot(this.vx, this.vz) * dt / 0.75;
  }
  /** runs after the vehicle modules so the cabin does not swim */
  camera(cam, dt) {
    const o = this.o, P = this.P; o.object.updateWorldMatrix(true, false); const m = o.object.matrixWorld; this.w.setFromMatrixPosition(m); if (dt > 0) { const d = Math.hypot(this.w.x - this.last.x, this.w.z - this.last.z) / dt; if (d < 120) this.v += (d - this.v) * (1 - Math.exp(-5 * dt)); this.last.copy(this.w); }
    this.sitK += ((this.seat ? 1 : 0) - this.sitK) * (1 - Math.exp(-4.5 * dt)); P.position.copy(this.p).applyMatrix4(m); this.w.copy(this.p); this.w.y += (o.eye ?? 1.68) - this.sitK * 0.38 + (P.settings.headBob ? Math.abs(Math.sin(this.phase * Math.PI)) * 0.02 * clamp(Math.hypot(this.vx, this.vz)) : 0); if (P.body.on) {      // over the shoulder, kept inside the cabin
      const b = o.bounds, D = 2.3, cp = Math.cos(this.pitch), ox = Math.cos(this.yaw) * 0.32, oz = Math.sin(this.yaw) * 0.32; let x = this.p.x + ox - Math.sin(this.yaw) * cp * D, y = this.w.y - Math.sin(this.pitch) * D + 0.05, z = this.p.z + oz + Math.cos(this.yaw) * cp * D;
      const inside = b && this.p.x > b[0] - 0.4 && this.p.x < b[2] + 0.4 && this.p.z > b[1] - 0.6 && this.p.z < b[3] + 0.6 ? 1 : 0; this.in = this.in === undefined ? inside : this.in + (inside - this.in) * (1 - Math.exp(-5 * dt)); if (b && this.in > 0.01) { const mx = o.open ? 0.5 : 0.62, k = this.in; x += (clamp(x, b[0] - mx, b[2] + mx) - x) * k; z += (clamp(z, b[1] - 0.3, b[3] + 0.3) - z) * k; y += (clamp(y, this.p.y + 0.5, this.p.y + (o.open ? 3 : 1.98)) - y) * k; } else y = Math.max(y, this.p.y + 0.4); this.w.set(x, y, z);
    }
    cam.position.copy(this.w.applyMatrix4(m));
    this.q.setFromRotationMatrix(m); this.e.set(this.pitch, -this.yaw, 0); cam.quaternion.copy(this.q).multiply(this.ql.setFromEuler(this.e)); this.e.setFromQuaternion(cam.quaternion); P.yaw = P.camYaw = -this.e.y; P.pitch = P.camPitch = this.e.x; P.nearHint = 0.06; return P.settings.fov;
  }
  exitSpot() { const o = this.o, P = this.P, e = o.exit?.(); if (e) return Array.isArray(e) ? e : [e.x, e.y, e.z]; const m = o.object.matrixWorld, y0 = P.position.y; for (const d of [2.6, -2.6, 4.5, -4.5]) { this.w.set(this.p.x + d, this.p.y, this.p.z).applyMatrix4(m); const y = P.world.floorAt(this.w.x, this.w.z, y0, 0.6); if (!(P.world.wy > y) && !P.world.blocked(this.w.x, this.w.z, 0.4, y + 0.45, y + 1.75) && !P.world.crosses(P.position.x, P.position.z, this.w.x, this.w.z, y + 0.6, y + 1.6, false)) return [this.w.x, y, this.w.z]; } const q = P.world.findFree(P.position.x, P.position.z, null, 0.4, 1.8, 80) || [P.position.x, P.position.z]; return [q[0], P.world.floorAt(q[0], q[1], y0 + 2, 1), q[1]]; }
}
