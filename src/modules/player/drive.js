// Arcade-realistic car: dynamic bicycle model (slip angles, friction circle, weight transfer), 5-speed automatic,
// four-point suspension over terrain/decks/curbs, prism collisions with spin, chase / hood / cockpit cameras.
import * as THREE from 'three';
import { clamp, lerp, smoothstep } from '../../core/util.js';
const G = 9.81, GEAR = [3.55, 2.15, 1.45, 1.08, 0.84], FINAL = 3.7, IDLE = 850, RED = 6300;
const torque = (r) => 330 * clamp(0.55 + 0.45 * smoothstep(900, 2600, r) - 0.35 * smoothstep(5000, 6800, r), 0, 1);
export const CAMS = ['chase', 'hood', 'cockpit'];

export class Car {
  /** v: result of createVehicle(). pose {x,y,z,yaw} yaw in radians, 0 = north, + = clockwise */
  constructor(P, v, pose, opt = {}) {
    this.P = P; this.w = P.world; this.veh = v; this.obj = v.object; this.dims = v.dims; this.opt = opt; const d = v.dims;
    this.L = d.wheelbase; this.a = this.L * 0.48; this.b = this.L * 0.52; this.m = opt.mass ?? clamp(330 * d.length * d.height * d.width / 2.6, 1150, 3600); this.Iz = this.m * (d.length * d.length + d.width * d.width) / 12 * 1.05; this.power = opt.power ?? 0.8;
    this.mu = 1; this.h = new Float32Array(4); this.obj.rotation.order = 'YXZ'; this.key = 'player:veh' + (Car.n = (Car.n || 0) + 1);
    this.cr = d.width * 0.5 + 0.04; const e = d.length / 2 - this.cr; this.ci = d.length > 4.9 ? [e, e / 3, -e / 3, -e] : [e, 0, -e]; this.lights = 0; this.sig = 0; this.name = opt.name || 'car'; this.reset(pose);
  }
  reset({ x, y, z, yaw }) {
    this.x = x; this.y = y; this.z = z; this.yaw = yaw; this.vx = this.vz = this.vy = this.r = 0; this.steer = this.si = this.lead = 0; this.dist = this.dist || 0; this.gear = 0; this.rpm = IDLE; this.shift = 0; this.thr = this.brk = 0; this.rev = false; this.slip = 0; this.skid = 0; this.ax = this.ay = 0; this.air = false;
    this.pT = this.rT = 0; this.sp = this.sr = this.spV = this.srV = 0; this.hv = this.hvV = this.stepV = 0; this.lookY = this.lookP = 0; this.camYaw = undefined; this.arm = undefined; this.settle(); this.apply();
  }
  settle() { this.sample(); this.y = (this.h[0] + this.h[1] + this.h[2] + this.h[3]) / 4; this.tilt(1); }
  get speed() { return Math.hypot(this.vx, this.vz); }
  get vf() { return this.vx * Math.sin(this.yaw) - this.vz * Math.cos(this.yaw); }
  sample() {
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw), t = this.dims.track / 2, w = this.w; this.sink = 0;
    for (let k = 0; k < 4; k++) { const f = k < 2 ? this.a : -this.b, r = k & 1 ? t : -t, g = this.h[k] = w.floorAt(this.x + s * f + c * r, this.z - c * f + s * r, this.y, 0.55); if (w.wy === w.wy && g < w.wy - 0.5) { this.sink++; this.wl = w.wy; } }
    this.kind = w.kind; this.ref = w.ref;
  }
  tilt(k) { const h = this.h, p = Math.atan2((h[0] + h[1] - h[2] - h[3]) / 2, this.L), r = Math.atan2((h[1] + h[3] - h[0] - h[2]) / 2, this.dims.track); this.pT += (clamp(p, -0.6, 0.6) - this.pT) * k; this.rT += (clamp(r, -0.5, 0.5) - this.rT) * k; }
  /** I = input, or null when nobody is at the wheel */
  update(dt, I) {
    const P = this.P, env = P.ctx.env, vf = this.vf, av = Math.abs(vf); let thr = I ? I.throttle : 0, brk = I ? I.brake : 1;
    if (I) { if (this.rev) { if (vf > -0.5 && thr > 0.05) this.rev = false; else { const t = thr; thr = brk; brk = t; } } else if (brk > 0.05 && vf < 0.6 && thr < 0.05) { this.rev = true; thr = brk; brk = 0; } }
    this.thr += (thr - this.thr) * (1 - Math.exp(-(thr > this.thr ? 5 : 10) * dt)); this.brk += (brk - this.brk) * (1 - Math.exp(-(brk > this.brk ? 6.5 : 13) * dt)); this.hand = I ? I.hand : true;
    const surf = P.surfaceAt(this.x, this.z, this.kind, this.ref), loose = surf === 'grass' || surf === 'dirt' || surf === 'sand' || surf === 'gravel' || surf === 'garden' || surf === 'woods' || surf === 'pitch' || surf === 'ballast'; this.surface = surf;
    this.mu = lerp(lerp(1.06, 0.74, clamp(env.wet)), 0.36, clamp(env.snow * 1.15)) * (loose ? 0.72 : 1); this.roll = loose ? 0.055 : lerp(0.013, 0.03, clamp(env.snow));
    // a key is all or nothing, hands on a wheel are not: turned in over about half a second (a tap is a small correction), let go it runs back by itself. Countersteer is quick
    const to = I ? I.steer : 0, si = this.si, back = to * si < 0 || Math.abs(to) < Math.abs(si), sr = (back ? 6 : 3.3 / (1 + av * 0.02) * (0.75 + 0.6 * Math.abs(si))) * dt; this.si += clamp(to - si, -sr, sr);
    const lim = Math.min(0.62, Math.atan(this.L * this.mu * G * 0.92 / Math.max(14, vf * vf)) + 0.014), beta = av > 4 ? clamp(this.slip, -0.5, 0.5) : 0, want = this.si * lim + (vf > 0 ? beta * 0.55 : 0), rate = (1.5 + 3 / (1 + av * 0.12)) * dt;   // + light countersteer help
    this.steer += clamp(want - this.steer, -rate, rate);
    const n = clamp(Math.ceil(dt * Math.max(120, av * 3.3)), 1, 40), h = dt / n; for (let i = 0; i < n; i++) this.step(h);
    this.audio(dt); this.visual(dt, I);
  }
  drive(vf) {
    if (this.rev) return -this.thr * 5200 * this.power * (this.m / 1700) * (1 - smoothstep(9, 13, -vf));
    if (this.shift > 0) return 0; return this.thr * torque(Math.max(1500, this.rpm)) * this.power * (this.m / 1700) * GEAR[this.gear] * FINAL * 0.9 / this.dims.wheelRadius * (this.rpm > RED ? 0.1 : 1);
  }
  step(h) {
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw), m = this.m, ox = this.x, oz = this.z, oyaw = this.yaw, vf = this.vx * s - this.vz * c, vr = this.vx * c + this.vz * s, av = Math.abs(vf), sg = vf < 0 ? -1 : 1; let Fx = 0, Fy = 0;
    if (!this.air) {
      const N = m * G, tr = clamp(this.ax * this.dims.cgHeight / this.L / G, -0.25, 0.25), Nf = N * (this.b / this.L - tr), Nr = N * (this.a / this.L + tr), mu = this.mu, muR = mu * (this.hand ? 0.52 : 1.03), cap = mu * N * 0.8, Fd = clamp(this.drive(vf), -cap, cap), eb = this.thr < 0.05 && !this.rev ? 0.05 * N * clamp(av / 4) : 0;
      const Fb = Math.min(this.brk * mu * N * 0.98 + (this.hand ? muR * Nr * 0.75 : 0) + eb + this.roll * N * clamp(av / 0.5), av * m / h * 0.9); Fx = Fd - sg * Fb - 0.42 * vf * av - N * Math.sin(this.pT);
      if (this.thr < 0.03 && av < 0.4) Fx = -vf * m / h * 0.2;      // hold on hills
      const D = this.steer, va = Math.max(av, 2.2), af = Math.atan2(vr + this.a * this.r, va) - D * sg, ar = Math.atan2(vr - this.b * this.r, va), use = clamp((Math.abs(Fd) * 0.55 + (this.brk + (this.hand ? 0.8 : 0)) * mu * Nr * 0.6) / Math.max(1, mu * Nr)), k = Math.sqrt(1 - Math.min(0.72, use * use));
      const Ff = -mu * Nf * Math.sin(1.45 * Math.atan(9.5 * af)) * Math.cos(D), Fr = -muR * Nr * Math.sin(1.45 * Math.atan(10.5 * ar)) * k, T = this.a * Ff - this.b * Fr - this.r * this.Iz * (this.hand ? 0.5 : 1.1);
      this.slip = av > 2 ? Math.atan2(vr, av) : 0; this.skid = clamp((Math.max(Math.abs(ar), Math.abs(af)) - 0.13) * 5) * clamp(av / 5) + (this.brk > 0.9 && av > 4 ? 0.35 : 0);
      const f = smoothstep(1.2, 5, av), rk = vf * Math.tan(D) / this.L; Fy = lerp(-vr * m / Math.max(h, 0.06), Ff + Fr, f); this.r += T / this.Iz * h * f; this.r += (rk - this.r) * (1 - f) * Math.min(1, 14 * h);      // kinematic at parking speed
      this.ax = lerp(this.ax, Fx / m, 0.08); this.ay = lerp(this.ay, Fy / m, 0.08); if (this.sink > 1) { const q = Math.exp(-2.2 * h); this.vx *= q; this.vz *= q; this.r *= q; }
    } else { this.ax *= 0.98; this.ay *= 0.98; this.r *= 1 - 0.2 * h; }
    this.vx += (s * Fx + c * Fy) / m * h; this.vz += (-c * Fx + s * Fy) / m * h; if (this.thr < 0.02 && !this.air && Math.hypot(this.vx, this.vz) < 0.04) this.vx = this.vz = 0;
    this.x += this.vx * h; this.z += this.vz * h; this.yaw += this.r * h;
    if (!this.w.ready(this.x, this.z)) { this.x = ox; this.z = oz; this.yaw = oyaw; this.vx *= 0.9; this.vz *= 0.9; return; }
    this.collide(); this.dist += vf * h;
    // no circle of it may have got to the other side of a wall, whatever pushed it (another car, a corner)
    for (const o of this.ci) { const a = ox + Math.sin(oyaw) * o, b = oz - Math.cos(oyaw) * o, y0 = this.y + 0.42, y1 = this.y + Math.min(1.7, this.dims.height); if (this.w.crosses(a, b, this.x + Math.sin(this.yaw) * o, this.z - Math.cos(this.yaw) * o, y0, y1) && !this.w.within(a, b, y0, y1)) { this.x = ox; this.z = oz; this.yaw = oyaw; this.vx *= 0.2; this.vz *= 0.2; this.r = 0; break; } }
    // vertical: follow the road, leave it over crests and drops
    this.sample(); let t = (this.h[0] + this.h[1] + this.h[2] + this.h[3]) / 4; if (this.sink > 1) t = Math.max(t, this.wl - 1.25);
    this.vy -= G * h; let y = this.y + this.vy * h;
    if (y <= t + (this.air ? 0 : 0.12)) { if (this.air && this.vy < -2.2) { this.hvV -= Math.min(-this.vy, 7) * 0.45; this.P.emit('land', { speed: -this.vy, vehicle: true, x: this.x, y: t, z: this.z }); } y = t; this.vy = vf * Math.sin(this.pT); this.air = false; } else this.air = true;
    this.stepV += y - this.y; this.y = y; if (!this.air) this.tilt(1 - Math.exp(-22 * h));
  }
  collide() {
    const w = this.w, P = this.P, y0 = this.y + 0.42, y1 = this.y + Math.min(1.7, this.dims.height); let stuck = false;
    for (let i = 0; i < this.ci.length; i++) {
      const o = this.ci[i], ax = Math.sin(this.yaw) * o, az = -Math.cos(this.yaw) * o; if (!w.push(this.x + ax, this.z + az, this.cr, y0, y1, 3, this.key)) continue;
      if (w.deep && w.depth > this.cr + 2.5) { stuck = true; break; } this.x = w.px - ax; this.z = w.pz - az; this.impulse(ax, az, w.nx, w.nz, Infinity, 0, 0, null);
    }
    if (stuck) { P.unstick(); return; }
    // other vehicles close by, as rows of moving circles
    const V = P.nearCars; for (let k = 0; k < V.length; k++) {
      const q = V[k]; if (Math.abs(q.y - this.y) > 2.5) continue; const qs = Math.sin(q.yaw), qc = -Math.cos(q.yaw), qe = Math.max(0, q.len / 2 - q.r);
      for (let i = 0; i < this.ci.length; i++) for (let j = -1; j < 2; j++) {
        const ax = Math.sin(this.yaw) * this.ci[i], az = -Math.cos(this.yaw) * this.ci[i], ex = this.x + ax - q.x - qs * qe * j, ez = this.z + az - q.z - qc * qe * j, d = Math.hypot(ex, ez), pen = this.cr + q.r - d; if (pen <= 0 || d < 1e-4) continue;
        const nx = ex / d, nz = ez / d; this.x += nx * pen; this.z += nz * pen; this.impulse(ax, az, nx, nz, q.mass, q.vx, q.vz, q);
      }
    }
  }
  impulse(ax, az, nx, nz, M, ovx, ovz, other) {
    const vx = this.vx - az * this.r, vz = this.vz + ax * this.r, vn = (vx - ovx) * nx + (vz - ovz) * nz; if (vn >= 0) return; const q = ax * nz - az * nx, j = -1.18 * vn / (1 / this.m + q * q / this.Iz + (M === Infinity ? 0 : 1 / M));
    this.vx += nx * j / this.m; this.vz += nz * j / this.m; this.r += q * j / this.Iz * 0.6; const tx = -nz, tz = nx, vt = vx * tx + vz * tz, f = clamp(-vt * this.m * 0.25, -0.3 * j, 0.3 * j); this.vx += tx * f / this.m; this.vz += tz * f / this.m;
    const now = this.P.time; if (-vn > 1.2 && now - (this.lastHit ?? -1) > 0.18) { this.lastHit = now; this.shake = Math.min(1, -vn / 14); this.P.emit('crash', { speed: -vn, x: this.x, y: this.y, z: this.z, other: other?.ref || null }); this.spV += (ax * Math.sin(this.yaw) - az * Math.cos(this.yaw) > 0 ? -1 : 1) * Math.min(1, -vn / 12); }
  }
  audio(dt) {
    const vf = Math.abs(this.vf), w = vf / this.dims.wheelRadius * (this.rev ? 3.4 : GEAR[this.gear]) * FINAL * 9.549; this.shift -= dt;
    if (this.rev) this.gear = 0; else if (this.shift <= 0 && !this.air) { const up = lerp(2300, 5900, this.thr), dn = lerp(1150, 2900, this.thr); if (w > up && this.gear < 4) { this.gear++; this.shift = 0.16; } else if (this.gear > 0 && w < dn && w * GEAR[this.gear - 1] / GEAR[this.gear] < up * 0.86) { this.gear--; this.shift = 0.1; } }
    const t = Math.max(w, IDLE + this.thr * 1500 * (1 - clamp(vf / 6))); this.rpm += (Math.min(t, RED + 200) - this.rpm) * (1 - Math.exp(-(this.shift > 0 ? 9 : 14) * dt));
  }
  visual(dt, I) {
    // sprung body: nose dives under braking, rolls out of corners
    const st = Math.min(dt, 0.033), tp = clamp(this.ax * 0.0062, -0.055, 0.045), tr = clamp(this.ay * 0.0078, -0.075, 0.075), v = this.veh, env = this.P.ctx.env;
    this.spV += ((tp - this.sp) * 95 - this.spV * 9) * st; this.sp += this.spV * st; this.srV += ((tr - this.sr) * 85 - this.srV * 8.5) * st; this.sr += this.srV * st; this.hv -= clamp(this.stepV - this.vf * Math.sin(this.pT) * dt, -0.3, 0.3); this.stepV = 0; this.hvV += (-this.hv * 190 - this.hvV * 17) * st; this.hv = clamp(this.hv + this.hvV * st, -0.16, 0.16);
    if (I) { if (I.hit('lights')) { this.lights = (this.lights + 1) % 3; this.manual = true; } if (I.hit('sigL')) { this.sig = this.sig === -1 ? 0 : -1; this.sigA = 0; } if (I.hit('sigR')) { this.sig = this.sig === 1 ? 0 : 1; this.sigA = 0; }
      if (this.sig) { this.sigA += this.r * dt * this.sig; if (this.sigA > 0.6 && this.steer * this.sig < 0.03) this.sig = 0; } }      // the lever springs back when the wheel does
    if (!this.manual) this.lights = env.lightsOn || env.rain > 0.2 || env.fog > 0.6 ? 1 : 0;
    const lk = this.lights + this.sig * 10 + (this.rev ? 100 : 0) + (I ? 0 : 1000); if (lk !== this.lk) { this.lk = lk; v.setLights?.({ head: I ? this.lights : 0, left: this.sig < 0, right: this.sig > 0, reverse: this.rev && !!I }); this.P.beams?.set(this, I ? this.lights : 0); }
    const bk = !!I && (this.brk > 0.05 || this.thr < 0.03 && !this.rev && Math.abs(this.vf) < 0.3); if (bk !== this.bk) { this.bk = bk; v.setBrake?.(bk ? 1 : 0); }
    v.setSteer?.(-this.steer); v.setWheels?.(this.dist); v.setPose?.(this.sp, this.sr); v.setGauges?.({ speed: Math.abs(this.vf) * 3.6, rpm: this.rpm / 7000, gear: this.rev ? 'R' : 'D' }); v.update?.(dt); this.apply();
  }
  apply() { const o = this.obj; o.position.set(this.x, this.y, this.z); o.rotation.set(this.pT, -this.yaw, this.rT); if (this.veh.body) this.veh.body.position.y = this.hv; o.updateMatrixWorld(true); }
  camera(cam, dt, I, mode) {
    const P = this.P, S = P.settings, W = P.world, sp = this.speed, d = this.dims; this.shake = Math.max(0, (this.shake || 0) - dt * 2.5);
    this.lookY += I.lookX; this.lookP += I.lookY; if (sp > 2 && !I.dragging && !I.touch.looking && performance.now() - I.lastLook > 1400) { const k = Math.exp(-2.6 * dt); this.lookY *= k; this.lookP *= k; } this.lookY = Math.atan2(Math.sin(this.lookY), Math.cos(this.lookY));
    const j = S.motionFx ? this.shake * 0.05 + clamp((sp - 28) / 40) * 0.004 : 0, jx = Math.sin(P.time * 71) * j, jy = Math.sin(P.time * 83 + 1) * j;
    if (mode === 'chase') {
      const vd = sp > 3 && this.vf > 0 ? Math.atan2(this.vx, -this.vz) : this.yaw, want = this.yaw + clamp(Math.atan2(Math.sin(vd - this.yaw), Math.cos(vd - this.yaw)), -0.7, 0.7) * 0.6 + this.lead; this.lead += (clamp(this.r * (this.vf > 0 ? 0.45 : 0), -0.42, 0.42) - this.lead) * (1 - Math.exp(-3.5 * dt)); if (this.camYaw === undefined) this.camYaw = want; this.camYaw += Math.atan2(Math.sin(want - this.camYaw), Math.cos(want - this.camYaw)) * (1 - Math.exp(-(3.2 + sp * 0.06) * dt));
      this.lookP = clamp(this.lookP, -1.2, 0.5); const y = this.camYaw + this.lookY, el = clamp(0.2 + (this.back = lerp(this.back || 0, this.rev && this.vf < -0.4 ? 0.16 : 0, 1 - Math.exp(-2.5 * dt))) - this.lookP * 0.9 - this.pT * 0.5, -0.05, 1.35), D = d.length * 1.02 + 1.9 + clamp(sp / 40) * 1.6, H = d.height * 0.82, px = this.x, py = this.y + H + this.hv, pz = this.z, ce = Math.cos(el), dx = -Math.sin(y) * ce, dy = Math.sin(el), dz = Math.cos(y) * ce;
      const back = d.length / 2 + 1.8, tr = this.trafficRay(px, py, pz, dx, dy, dz, D + 0.4) - 0.4, close = tr < back; this.over = lerp(this.over || 0, close ? Math.max(0, this.rayTop + 0.45 - py) : 0, 1 - Math.exp(-(close ? 9 : 1.5) * dt));      // right in front of another vehicle: look over it, never from inside the own car
      const m = clamp(Math.min(W.raycast(px, py, pz, dx, dy, dz, D + 0.4, this.key, 1) - 0.4, Math.max(tr, back)), 1.2, D); this.arm = this.arm === undefined || m < this.arm ? m : this.arm + (m - this.arm) * (1 - Math.exp(-3 * dt)); const ey = this.ey ||= { x: 0, y: 0, z: 0 }; ey.x = px + dx * this.arm; ey.y = py + dy * this.arm; ey.z = pz + dz * this.arm; W.eye(ey, 0.25); const X = ey.x, Z = ey.z, Y0 = ey.y; let Y = Math.max(Y0, W.floorAt(X, Z, Y0, 0.6) + 0.45, this.over > 0.02 ? py + this.over : -1e9); if (W.wy === W.wy) Y = Math.max(Y, W.wy + 0.5);
      const lx = this.x + Math.sin(y) * 1.4 - X, ly = this.y + H * 0.95 - Y + clamp(sp / 40) * 0.3, lz = this.z - Math.cos(y) * 1.4 - Z; cam.position.set(X + jx, Y + jy, Z); cam.rotation.set(Math.atan2(ly, Math.hypot(lx, lz)), -Math.atan2(lx, -lz), S.motionFx ? clamp(-this.ay * 0.0022, -0.02, 0.02) : 0); P.nearHint = 0.15;
    } else {
      const ck = mode === 'cockpit', e = this.tv || (this.tv = new THREE.Vector3()), q = this.q1 || (this.q1 = new THREE.Quaternion()), E = this.e1 || (this.e1 = new THREE.Euler(0, 0, 0, 'YXZ')); this.lookP = clamp(this.lookP, -1.1, 1); this.lookY = clamp(this.lookY, -2.6, 2.6);
      if (ck && this.veh.seat) e.copy(this.veh.seat); else e.set(0, d.height * 0.9, -d.length * 0.17); e.y += this.hv * (ck ? 0.75 : 1); if (ck) { e.x += clamp(this.ay * -0.004, -0.04, 0.04) + clamp(this.lookY, -1, 1) * 0.1; e.z += clamp(this.ax * 0.006, -0.05, 0.05); } e.applyMatrix4(this.obj.matrixWorld); cam.position.set(e.x + jx * 0.3, e.y + jy * 0.4, e.z);
      E.set(this.lookP + this.sp * (ck ? 0.35 : 1), -this.lookY - (S.motionFx ? clamp(this.steer * 0.35, -0.12, 0.12) : 0), this.sr * (ck ? 0.3 : 1)); cam.quaternion.copy(this.obj.quaternion).multiply(q.setFromEuler(E)); P.nearHint = ck ? 0.05 : 0.1;
    }
    return S.fov + (S.motionFx ? clamp((sp - 8) / 35) * 13 : 0) + (mode === 'cockpit' ? 2 : 0);
  }
  /** how far the camera's arm reaches before it runs into a truck, bus or streetcar */
  trafficRay(px, py, pz, dx, dy, dz, D) {
    const V = this.P.nearCars; let best = D; for (let k = 0; k < V.length; k++) {
      const q = V[k], h = q.kind === 'transit' ? 3.4 : q.ref.dims?.height ?? 1.6; if (py > q.y + h + 0.3 && dy >= 0) continue; const s = Math.sin(q.yaw), c = -Math.cos(q.yaw), ox = px - q.x, oz = pz - q.z, f = ox * s + oz * c, r = oz * s - ox * c, df = dx * s + dz * c, dr = dz * s - dx * c; let a = 0, b = best;
      for (const [o, d, e] of [[f, df, q.len / 2 + 0.3], [r, dr, q.r + 0.3]]) { if (Math.abs(d) < 1e-5) { if (Math.abs(o) > e) b = -1; continue; } const u = (-e - o) / d, v = (e - o) / d; a = Math.max(a, Math.min(u, v)); b = Math.min(b, Math.max(u, v)); } if (a < b && a > 0 && py + dy * a < q.y + h + 0.3) { best = a; this.rayTop = q.y + h; }
    } return best;
  }
  /** leave it parked: solid for walkers, usable again */
  park() { this.update(0.001, null); this.vx = this.vz = this.r = 0; const s = Math.sin(this.yaw), c = -Math.cos(this.yaw), l = this.dims.length / 2, w = this.dims.width / 2, p = (f, r) => [this.x + s * f - c * r, this.z + c * f + s * r]; this.P.ctx.collision.addSolids(this.key, [{ poly: [p(l, -w), p(l, w), p(-l, w), p(-l, -w)], y0: this.y - 0.2, y1: this.y + this.dims.height, vehicle: true }]); this.parked = true; }
  unpark() { this.P.ctx.collision.removeKey(this.key); this.parked = false; this.lk = null; }
  /** a free place beside the car to step out: driver's side first */
  exitSpot() {
    const w = this.w, s = Math.sin(this.yaw), c = -Math.cos(this.yaw), D = this.dims.width / 2 + 0.55, l = this.dims.length / 2 + 0.7;
    for (const [f, r] of [[0.2, -D], [0.2, D], [-l, 0], [l, 0], [0.2, -D - 1.2], [0.2, D + 1.2]]) { const x = this.x + s * f - c * r, z = this.z + c * f + s * r, y = w.floorAt(x, z, this.y, 0.8); if (Math.abs(y - this.y) < 1.2 && !w.blocked(x, z, 0.33, y + 0.45, y + 1.75) && !w.crosses(this.x, this.z, x, z, y + 0.6, y + 1.6, false)) return [x, y, z]; }
    return w.beside(this.x, this.z, this.y);
  }
  dispose() { this.unpark(); this.veh.dispose?.(); this.obj.removeFromParent(); }
}
