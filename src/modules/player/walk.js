// Walking, running, jumping, crouching, swimming + the first/third person camera that goes with them.
import { clamp, lerp } from '../../core/util.js';
const R = 0.32, G = 14.5, UP = 0.45, H = 1.78, HC = 1.2, EYE = 1.68, EYEC = 1.02;

export class Walk {
  constructor(P) { this.P = P; this.w = P.world; this.vx = this.vy = this.vz = 0; this.grounded = true; this.swim = false; this.crouch = 0; this.phase = 0; this.stride = 0; this.foot = 0; this.dip = 0; this.dipV = 0; this.stepY = 0; this.bobK = 0; this.coyote = 0; this.buffer = 0; this.runT = 0; this.surface = 'concrete'; this.arm = 0; this.slope = 0; this.idleT = 0; this.sway = 0; }
  enter() { this.vx = this.vy = this.vz = 0; this.stepY = 0; this.dip = this.dipV = 0; this.grounded = true; this.swim = false; this.buffer = 0; this.exitArm = 0; }
  get speed() { return Math.hypot(this.vx, this.vz); }
  get height() { return lerp(H, HC, this.crouch); }
  update(dt, I) {
    const P = this.P, p = P.position, w = this.w;
    // stance
    let cr = I.crouch && !this.swim ? 1 : 0; if (!cr && this.crouch > 0.05 && w.ceiling(p.x, p.z, p.y + 0.9, p.y + H) < Infinity) cr = 1;
    this.crouch += (cr - this.crouch) * (1 - Math.exp(-12 * dt)); if (Math.abs(cr - this.crouch) < 0.002) this.crouch = cr;
    // wish velocity in the horizontal plane
    const mv = Math.hypot(I.mx, I.mz), run = I.run && I.mz > -0.2 && this.crouch < 0.5; this.runT = run && mv > 0.3 ? this.runT + dt : 0; const S = P.settings.walkSpeed;
    let top = this.crouch > 0.5 ? 1.15 : run ? lerp(6, 8.6, clamp((this.runT - 1.2) / 2.5)) : 2.15; if (this.swim) top = run ? 2.3 : 1.35; else if (I.mz < -0.1) top *= 0.75; top *= S * this.slopeK(I) * (1 - 0.15 * clamp(P.ctx.env.snow));
    const sn = Math.sin(P.yaw), cs = Math.cos(P.yaw), wx = (cs * I.mx + sn * I.mz) * top, wz = (sn * I.mx - cs * I.mz) * top;
    const k = 1 - Math.exp(-(this.swim ? 2.5 : this.grounded ? (mv > 0.05 ? 10 : 13) : mv > 0.05 ? 5.5 : 0.8) * dt); this.vx += (wx - this.vx) * k; this.vz += (wz - this.vz) * k; if (!mv && this.grounded && Math.hypot(this.vx, this.vz) < 0.03) this.vx = this.vz = 0;
    this.buffer = I.hit('jump') || (I.touch.jump && this.grounded && !this.tj) ? 0.13 : this.buffer - dt; this.tj = I.touch.jump; this.coyote = this.grounded ? 0.1 : this.coyote - dt;
    if (this.buffer > 0 && this.coyote > 0 && !this.swim) { this.vy = 4.75; this.grounded = false; this.coyote = this.buffer = 0; P.emit('jump', { surface: this.surface }); }
    this.climb = I.jump; const n = clamp(Math.ceil(dt * Math.max(this.speed, Math.abs(this.vy) * 0.5, 1) / 0.12), 1, 80), h = dt / n; for (let i = 0; i < n; i++) this.step(h);
    this.feel(dt, mv);
  }
  slopeK() { return this.slope > 0.45 ? clamp(1.35 - this.slope * 0.78, 0.35, 1) : 1; }
  step(h) {
    const P = this.P, p = P.position, w = this.w, ox = p.x, oz = p.z, oy = p.y; let x = ox + this.vx * h, z = oz + this.vz * h;
    if (!w.ready(x, z)) { x = ox; z = oz; this.vx *= 0.5; this.vz *= 0.5; }
    const up = this.swim ? (this.climb ? 3.6 : 2.1) : this.grounded ? UP : 0.28;
    if (w.push(x, z, R, oy + up, oy + this.height)) {
      if (w.deep && w.depth > R + 1.2) { P.unstick(); return; }
      if (!w.clear && w.push(w.px, w.pz, R, oy + up, oy + this.height)) { w.px = ox; w.pz = oz; }         // wedged in a corner
      else if (w.crosses(ox, oz, w.px, w.pz, oy + up, oy + this.height) && !w.within(ox, oz, oy + up, oy + this.height)) { w.px = ox; w.pz = oz; }   // pushed out on the far side of something thin
      const px = w.px, pz = w.pz, nx = w.nx, nz = w.nz; if ((px - ox) * this.vx + (pz - oz) * this.vz < 0 && !w.blocked(ox, oz, R - 0.1, oy + up, oy + this.height)) { w.px = ox; w.pz = oz; this.vx *= 0.5; this.vz *= 0.5; } else { w.px = px; w.pz = pz; } w.nx = nx; w.nz = nz;      // wedged between two things: stand still instead of trembling
      const vn = this.vx * w.nx + this.vz * w.nz; if (vn < 0) { this.vx -= vn * w.nx; this.vz -= vn * w.nz; } x = w.px; z = w.pz;
    }
    p.x = x; p.z = z; const f = w.floorAt(x, z, oy, up), kind = w.kind, ref = w.ref, wy = w.wy, d = Math.hypot(x - ox, z - oz);
    // water
    if (wy === wy && f < wy - 1.15 && oy < wy - (this.swim ? 0.7 : 1.05)) {
      if (!this.swim) { this.swim = true; P.emit('splash', { speed: -this.vy + this.speed, x, y: wy, z }); this.stepY += oy - (wy - 1.42); p.y = wy - 1.42; this.vy = 0; }
      this.grounded = false; const t = wy - 1.42 + Math.sin(P.time * 1.7) * 0.05; p.y += (t - p.y) * (1 - Math.exp(-5 * h)); this.surface = 'water'; this.slope = 0; return;
    }
    if (this.swim) { this.swim = false; this.grounded = true; this.vy = 0; }
    if (this.grounded) {
      const dy = f - oy; if (dy > 0 && w.ceiling(x, z, oy + 0.6, f + this.height) < Infinity) { p.x = ox; p.z = oz; this.vx = this.vz = 0; return; } if (dy < -0.5) { this.grounded = false; this.vy = 0; } else { p.y = f; this.stepY -= dy; if (d > 1e-4) this.slope = lerp(this.slope, dy / d, 0.12); this.support(kind, ref); }
    }
    if (!this.grounded) {
      this.vy = Math.max(this.vy - G * h, -55); let y = oy + this.vy * h;
      if (this.vy > 0) { const c = w.ceiling(x, z, oy + this.height - 0.3, y + this.height + 0.05); if (c < Infinity) { y = Math.min(y, Math.max(oy, c - this.height - 0.05)); this.vy = 0; } }
      const g = this.vy <= 0 ? w.floorAt(x, z, Math.max(oy, y), up) : f; if (y <= g && (this.vy <= 0 || g > oy)) { if (w.wy === w.wy && g < w.wy - 1.15) { p.y = y; return; } const v = -this.vy; this.stepY -= g - y; y = g; this.grounded = true; this.vy = 0; this.support(w.kind, w.ref); this.dipV -= clamp(v * 0.16, 0, 1.6); if (v > 2) P.emit('land', { speed: v, surface: this.surface, x, y, z }); }
      p.y = y;
    }
  }
  support(kind, ref) { this.kind = kind; this.ref = ref; }
  feel(dt, mv) {
    const P = this.P, sp = this.speed, moving = this.grounded && sp > 0.4;
    this.bobK += ((moving ? 1 : 0) - this.bobK) * (1 - Math.exp(-9 * dt)); if (moving) { const len = 0.62 + sp * 0.12; this.phase += sp * dt / len; const s = Math.floor(this.phase); if (s !== this.stride) { this.stride = s; this.foot ^= 1; this.surface = P.surfaceAt(P.position.x, P.position.z, this.kind, this.ref); P.emit('footstep', { surface: this.surface, foot: this.foot, speed: sp, run: sp > 3.5, wet: P.ctx.env.wet, snow: P.ctx.env.snow, x: P.position.x, y: P.position.y, z: P.position.z }); } }
    this.stepY *= Math.exp(-13 * dt); this.stepY = clamp(this.stepY, -1.4, 1.4); this.dipV += (-140 * this.dip - 15 * this.dipV) * Math.min(dt, 0.03); this.dip += this.dipV * Math.min(dt, 0.03);
    this.swimT = this.swim ? (this.swimT || 0) + dt : 0; if (this.swimT > 14 && !this.swimHint) { this.swimHint = true; P.toast('Long swim. Press F to fly back to shore'); }
  }
  camera(cam, dt) {
    const P = this.P, p = P.position, S = P.settings, sp = this.speed, bob = S.headBob ? this.bobK * S.bobAmount : 0, a = this.phase * Math.PI, amp = clamp(sp / 6), y = Math.abs(Math.sin(a)) * lerp(0.022, 0.062, amp) * bob, side = Math.cos(a) * lerp(0.012, 0.03, amp) * bob;
    const eye = lerp(EYE, EYEC, this.crouch) + y + (S.headBob ? this.dip : 0) + this.stepY, sn = Math.sin(P.camYaw), cs = Math.cos(P.camYaw), tp = P.body.on ? 1 : 0;
    this.arm += (tp - this.arm) * (1 - Math.exp(-8 * dt)); if (Math.abs(tp - this.arm) < 0.003) this.arm = tp;
    let x = p.x + cs * side, z = p.z + sn * side, ey = p.y + eye;
    if (this.arm > 0.001) {     // shoulder camera on a sprung arm
      const D = (S.thirdDistance + 2.6 * (P.body.seq?.cam || 0)) * this.arm, cp = Math.cos(P.camPitch), dx = -sn * cp, dy = -Math.sin(P.camPitch), dz = cs * cp, o = 0.42 * this.arm; let px = p.x + cs * o, pz = p.z + sn * o; if (P.world.push(px, pz, 0.2, ey - 0.2, ey + 0.2)) { px = P.world.px; pz = P.world.pz; } if (P.world.crosses(p.x, p.z, px, pz, ey - 0.1, ey + 0.1)) { px = p.x; pz = p.z; }
      const m = Math.min(D, P.world.raycast(px, ey, pz, dx, dy, dz, D + 0.3) - 0.3); this.armD = this.armD === undefined || m < this.armD ? Math.max(0.2, m) : this.armD + (m - this.armD) * (1 - Math.exp(-5 * dt));
      x = px + dx * this.armD; z = pz + dz * this.armD; const ce = this.ce ||= { x: 0, y: 0, z: 0 }; ce.x = x; ce.y = ey + dy * this.armD; ce.z = z; P.world.eye(ce); if (!P.world.crosses(px, pz, ce.x, ce.z, ce.y - 0.05, ce.y + 0.05)) { x = ce.x; z = ce.z; } ey = Math.max(ce.y, P.world.floorAt(x, z, ey, 0.3) + 0.25);
    } else this.armD = undefined;
    cam.position.set(x, ey, z); const roll = S.headBob ? Math.cos(a) * 0.0022 * bob * (1 + amp) : 0; cam.rotation.set(P.camPitch, -P.camYaw, roll);
    return S.fov + (S.motionFx ? clamp((sp - 3.5) / 5) * 7 : 0);
  }
}
