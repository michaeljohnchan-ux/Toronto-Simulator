// The player's own body: motion capture for walking, running, standing and sitting, with hips, hands and feet solved onto whatever the player holds, pedals or climbs into.
// The pose is computed here every frame and written into one spare row of the crowd's bone texture (78 texels), so the body is drawn with the crowd at no extra draw call.
// Model space: +z forward, +x the body's LEFT, y up, origin on the ground. Vehicles face -z: x and z change sign (see v2m in player/poses.js).
import * as THREE from 'three';
const NB = 26, V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), Q = () => new THREE.Quaternion(), clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v, X = V(1), Y = V(0, 1), Z = V(0, 0, 1), HALF = Q().set(0, 1, 0, 0);
const t1 = V(), t2 = V(), t3 = V(), t4 = V(), t5 = V(), q1 = Q(), q2 = Q(), m1 = new THREE.Matrix4(), m2 = new THREE.Matrix4();
/** rotation taking the frame (u0, n0) to (u, n); n is made square to u */
function frame(u0, n0, u, n, out) { t4.crossVectors(u0, n0).normalize(); t5.crossVectors(t4, u0); m1.makeBasis(u0, t5, t4); t4.crossVectors(u, n).normalize(); t5.crossVectors(t4, u).normalize(); m2.makeBasis(u, t5, t4); return out.setFromRotationMatrix(m2.multiply(m1.transpose())); }

export class Rig {
  constructor(B, bake, id) {
    this.B = B; this.bake = bake; this.id = id; this.par = B.m.parent; const J = this.J = Array.from({ length: NB }, (_, b) => V(B.J(id, b, 0), B.J(id, b, 1), B.J(id, b, 2))), b = B.bone; this.b = b; this.off = J.map((j, i) => this.par[i] < 0 ? j.clone() : j.clone().sub(J[this.par[i]]));
    this.lq = J.map(Q); this.wq = J.map(Q); this.wp = J.map(() => V()); this.hipY = J[b.thighL].y; this.w = { idle: 1, walk: 0, run: 0, sit: 0 }; this.ph = { idle: 0, walk: 0, run: 0, sit: 0 }; this.root = V(); this.fl = [0, 0]; this.drop = 0;
    const limb = (u, m, e, pole) => { const u0 = J[m].clone().sub(J[u]), f0 = J[e].clone().sub(J[m]), line = J[e].clone().sub(J[u]).normalize(), n0 = pole ? pole.clone().cross(line).normalize() : u0.clone().cross(f0).normalize(); return { u, m, e, l1: u0.length(), l2: f0.length(), u0: u0.normalize(), f0: f0.normalize(), n0, on: 0 }; };
    this.limbs = { footL: limb(b.thighL, b.shinL, b.footL, Z), footR: limb(b.thighR, b.shinR, b.footR, Z), handL: limb(b.armL, b.foreL, b.handL), handR: limb(b.armR, b.foreR, b.handR) };
    this.grip = [12, 17].map(k => this.clipQ('push', 0, k, Q())); this.fdir = { handL: J[b.fingL].clone().sub(J[b.handL]).normalize(), handR: J[b.fingR].clone().sub(J[b.handR]).normalize() }; this.lookY = this.lookP = 0;
  }
  clipQ(name, row, b, out) { const o = ((this.B.clip[name].row + row) * NB + b) * 4, q = this.B.P.cq; return out.set(q[o], q[o + 1], q[o + 2], q[o + 3]).normalize(); }
  /** adds clip * weight into the local pose */
  add(name, w, first) {
    const c = this.B.clip[name], f = (this.ph[name] % 1) * c.n, i = Math.floor(f) % c.n, j = (i + 1) % c.n, k = f - Math.floor(f), P = this.B.P, st = P.croot.length / this.B.m.rows, r = (n) => P.croot[(c.row + i) * st + n] / 2e4 * (1 - k) + P.croot[(c.row + j) * st + n] / 2e4 * k;
    for (let b = 0; b < NB; b++) { this.clipQ(name, i, b, q1).slerp(this.clipQ(name, j, b, q2), k); if (first) this.lq[b].copy(q1); else this.lq[b].slerp(q1, w); } t1.set(r(0), r(1), r(2)).multiplyScalar(this.J[0].y); if (first) this.root.copy(t1); else this.root.lerp(t1, w);
  }
  /** s: {speed, grounded, crouch, swim, pose?, k?}. pose (all optional): place [x,y,z,yaw] of the body, sit 0..1 (seated motion capture instead of standing), hips [x,y,z] of the hip joints, lean, twist, look [yaw,pitch], footL/footR {p:ankle, pitch, w, out}, handL/handR {p:wrist, dir, w, grip}. k: weight of pose */
  solve(dt, s) {
    const p = s.pose, k = p ? clamp(s.k ?? 1) : 0, sp = s.speed || 0, W = this.w, sit = (p?.sit || 0) * k, go = clamp((sp - .15) / .5) * (1 - sit), run = clamp((sp - 2.6) / 1.6), want = { sit, run: go * run, walk: go * (1 - run) }; want.idle = 1 - sit - want.run - want.walk; const e = 1 - Math.exp(-9 * dt); for (const n in W) W[n] = n === 'sit' ? want[n] : W[n] + (want[n] - W[n]) * e;
    const C = this.B.clip; this.ph.idle += dt / C.idle.dur; this.ph.sit += dt / C.sit.dur; if (s.grounded !== false) { const hz = Math.min(sp / (this.J[0].y * (C.walk.travel * (1 - run) + C.run.travel * run)), 1.95); this.ph.walk = this.ph.run = (this.ph.walk + hz * dt * (s.back ? -1 : 1) + 1) % 1; }
    let sum = 0; for (const n of ['idle', 'walk', 'run', 'sit']) { const w = W[n]; if (w < .002) continue; sum += w; this.add(n, w / sum, sum === w); }
    const b = this.b, L = this.lq, lean = (p?.lean || 0) * k + (s.swim ? 1.1 : 0) + (s.crouch || 0) * .55, tw = (p?.twist || 0) * k; if (lean || tw) { q1.setFromAxisAngle(X, lean * .4); q2.setFromAxisAngle(Y, tw * .3); L[0].premultiply(q1); q1.setFromAxisAngle(X, lean * .2); for (const i of [b.spine1, b.spine2, b.chest]) L[i].premultiply(q1).premultiply(q2); q1.setFromAxisAngle(X, -lean * .42); L[b.neck].premultiply(q1); L[b.head].premultiply(q1); }
    const ly = clamp(p?.look ? p.look[0] * k : s.look || 0, -1.1, 1.1), lp = p?.look ? p.look[1] * k : 0, ke = 1 - Math.exp(-6 * dt); this.lookY += (ly - this.lookY) * ke; this.lookP += (lp - this.lookP) * ke; q1.setFromAxisAngle(Y, this.lookY * .4); L[b.neck].premultiply(q1); q1.setFromAxisAngle(Y, this.lookY * .5); L[b.head].premultiply(q1).multiply(q2.setFromAxisAngle(X, this.lookP));
    // body placement: feet origin (place) and the hip point
    const pl = p?.place, yaw = pl ? pl[3] : 0, wq = this.wq, wp = this.wp; q1.setFromAxisAngle(Y, yaw); wq[0].copy(q1).multiply(L[0]); wp[0].copy(this.J[0]).add(this.root); wp[0].y -= (s.crouch || 0) * .42 - this.drop; wp[0].applyQuaternion(q1); if (pl) wp[0].add(t1.set(pl[0], pl[1], pl[2]));
    if (p?.hips) { t2.copy(this.J[b.thighL]).add(this.J[b.thighR]).multiplyScalar(.5).sub(this.J[0]).applyQuaternion(wq[0]); t1.set(...p.hips).sub(t2); wp[0].lerp(t1, k * (p.hipsW ?? 1)); }
    for (let i = 1; i < NB; i++) { const r = this.par[i]; wq[i].copy(wq[r]).multiply(L[i]); wp[i].copy(this.off[i]).applyQuaternion(wq[r]).add(wp[r]); }
    // each foot on the ground under it (stairs, curbs, slopes), the hips as low as the lower one needs. plant(x, z) -> height there above the body's origin
    { const f = this.fl, k2 = 1 - Math.exp(-16 * dt); let i = 0; for (const n of ['footL', 'footR']) { const q = wp[this.limbs[n].e], d = s.plant && !p ? s.plant(q.x, q.z) : 0; f[i] += (d - f[i]) * (d > f[i] ? 1 - Math.exp(-40 * dt) : k2); if (Math.abs(f[i]) < .002) f[i] = 0; i++; }
      if (f[0] || f[1] || this.drop) { const d0 = this.drop; i = 0; for (const n of ['footL', 'footR']) { const l = this.limbs[n], q = wp[l.e]; this.reach(l, t3.set(q.x, q.y - d0 + f[i++], q.z), .999, q1.setFromAxisAngle(Y, yaw), 0, KEEP); } } this.drop = Math.min(0, f[0], f[1]) * (s.plant && !p ? 1 : 0); if (this.drop > -.004) this.drop = 0; }
    if (s.crouch > .02) for (const n of ['footL', 'footR']) { const l = this.limbs[n], y = wp[l.e].y; this.reach(l, t3.set(wp[l.e].x, y + s.crouch * .42, wp[l.e].z), s.crouch, q1.setFromAxisAngle(Y, yaw), 0); }
    if (p) for (const n of ['footL', 'footR', 'handL', 'handR']) { const T = p[n]; if (!T) continue; const w = k * (T.w ?? 1); if (w < .001) continue; this.reach(this.limbs[n], t3.set(T.p[0], T.p[1], T.p[2]), w, q1.setFromAxisAngle(Y, T.yaw ?? yaw), T.out || 0, T, n); }
    return this;
  }
  /** two-bone reach of the limb's end to T with weight w, then the end's own direction */
  reach(l, T, w, face, out, o, name) {
    const wq = this.wq, wp = this.wp, a = wp[l.u], hand = name && name[0] === 'h', side = l.u0.x > 0 ? 1 : -1; T.lerpVectors(wp[l.e], T, w); const d = t1.subVectors(T, a); let D = d.length(); const mx = (l.l1 + l.l2) * .998, mn = Math.abs(l.l1 - l.l2) + .02; if (D > mx) { d.multiplyScalar(mx / D); D = mx; } else if (D < mn) { d.multiplyScalar(mn / (D || 1)); D = mn; } const u = d.clone().multiplyScalar(1 / D);
    const pole = hand ? V(side * (.45 + out), -.75, -.55).applyQuaternion(face) : V(side * out, 0, 1).applyQuaternion(face); if (w < 1) { t2.copy(wp[l.m]).sub(a).addScaledVector(u, -t2.dot(u)); if (t2.lengthSq() > 1e-4) pole.lerp(t2.normalize(), 1 - w); }
    pole.addScaledVector(u, -pole.dot(u)).normalize(); const c = clamp((l.l1 * l.l1 + D * D - l.l2 * l.l2) / (2 * l.l1 * D), -1, 1), h = Math.sqrt(1 - c * c) * l.l1; const mid = wp[l.m]; mid.copy(a).addScaledVector(u, c * l.l1).addScaledVector(pole, h); wp[l.e].copy(a).add(d);
    const n = pole.clone().cross(u).normalize(), e = l.e, tip = e + 1; frame(l.u0, l.n0, t2.subVectors(mid, a).normalize(), n, wq[l.u]); const was = q2.copy(wq[e]); frame(l.f0, l.n0, t2.subVectors(wp[e], mid).normalize(), n, wq[l.m]);
    if (hand) { wq[e].copy(wq[l.m]); if (o.dir) { t2.copy(this.fdir[name]).applyQuaternion(wq[e]); q2.setFromUnitVectors(t2, t3.set(...o.dir).normalize()); wq[e].premultiply(q2); } if (w < 1) wq[e].slerp(was, (1 - w) * .5); q1.copy(this.lq[tip]); if (o.grip !== 0) q1.slerp(this.grip[name === 'handL' ? 0 : 1], w); wq[tip].copy(wq[e]).multiply(q1); }
    else { q1.copy(face).multiply(t6.setFromAxisAngle(X, o?.pitch || 0)); wq[e].copy(was); if (!o?.keep) wq[e].slerp(q1, w); wq[tip].copy(wq[e]).multiply(this.lq[tip]); }
    wp[tip].copy(this.off[tip]).applyQuaternion(wq[e]).add(wp[e]);
  }
  /** writes the pose to row `row` of the bone texture; tilt: rotation about the origin (leaning bike, sloping street) */
  write(row, tilt) {
    const { data: D, W } = this.bake, half = THREE.DataUtils.toHalfFloat, s = (row * W + this.id * NB * 3) * 4;
    for (let b = 0; b < NB; b++) {
      q1.copy(this.wq[b]).normalize(); t1.copy(this.wp[b]); if (tilt) { q1.premultiply(tilt); t1.applyQuaternion(tilt); } const E = m1.makeRotationFromQuaternion(q1).elements, j = this.J[b], o = s + b * 12, w = [t1.x, t1.y, t1.z];
      for (let k = 0; k < 3; k++) { D[o + k * 4] = half(E[k]); D[o + k * 4 + 1] = half(E[4 + k]); D[o + k * 4 + 2] = half(E[8 + k]); D[o + k * 4 + 3] = half(w[k] - E[k] * j.x - E[4 + k] * j.y - E[8 + k] * j.z); }
    }
    this.bake.tex.addUpdateRange(s, NB * 12); this.bake.tex.needsUpdate = true;
  }
}
const t6 = Q(), KEEP = { keep: true };
/** yaw (about y, model convention) and the remaining tilt of an object that faces -z */
export function split(q, tilt) { t1.set(0, 0, -1).applyQuaternion(q); const h = Math.atan2(-t1.x, -t1.z) + Math.PI; tilt.setFromAxisAngle(Y, -h).multiply(q).multiply(HALF); return h; }
