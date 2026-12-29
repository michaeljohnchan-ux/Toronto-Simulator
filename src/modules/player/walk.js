// Walking, running, jumping, crouching, swimming + the first/third person camera that goes with them.
import { clamp, lerp } from '../../core/util.js';
const R = 0.32, G = 14.5, UP = 0.45, H = 1.78, HC = 1.2, EYE = 1.68, EYEC = 1.02, FEEL = [5, 9, 13, 17].map(d => d * Math.PI / 180);
/** critically damped: o[k] goes to `to` with no jump in speed (kept in o[v]) and no overshoot, the same at every frame rate */
const ease = (o, k, v, to, w, dt) => { const d = o[k] - to, c = (o[v] + w * d) * dt, e = Math.exp(-w * dt); o[k] = to + (d + c) * e; o[v] = (o[v] - w * c) * e; };

export class Walk {
  constructor(P) { this.P = P; this.w = P.world; this.vx = this.vy = this.vz = 0; this.grounded = true; this.swim = false; this.crouch = 0; this.phase = 0; this.stride = 0; this.foot = 0; this.stepY = 0; this.stepV = 0; this.bobK = 0; this.coyote = 0; this.buffer = 0; this.runT = 0; this.surface = 'concrete'; this.arm = this.armV = 0; this.slope = 0; this.idleT = 0; this.sway = 0; }
  enter() { this.vx = this.vy = this.vz = 0; this.stepY = this.stepV = 0; this.reach = this.low = undefined; this.reachV = this.lowV = 0; this.grounded = true; this.swim = false; this.buffer = 0; this.exitArm = 0; }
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
    ease(this, 'stepY', 'stepV', 0, 14, h); this.stepY = clamp(this.stepY, -1.4, 1.4);      // curbs, stairs and landings: the feet are there at once, body and camera follow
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
      const g = this.vy <= 0 ? w.floorAt(x, z, Math.max(oy, y), up) : f; if (y <= g && (this.vy <= 0 || g > oy)) { if (w.wy === w.wy && g < w.wy - 1.15) { p.y = y; return; } const v = -this.vy; this.stepY -= g - y; y = g; this.grounded = true; this.vy = 0; this.support(w.kind, w.ref); this.stepV -= clamp(v, 0, 6); if (v > 2) P.emit('land', { speed: v, surface: this.surface, x, y, z }); }
      p.y = y;
    }
  }
  support(kind, ref) { this.kind = kind; this.ref = ref; }
  feel(dt, mv) {
    const P = this.P, sp = this.speed, moving = this.grounded && sp > 0.4;
    this.bobK += ((moving ? 1 : 0) - this.bobK) * (1 - Math.exp(-9 * dt)); if (moving) { const len = 0.62 + sp * 0.12; this.phase += sp * dt / len; const s = Math.floor(this.phase); if (s !== this.stride) { this.stride = s; this.foot ^= 1; this.surface = P.surfaceAt(P.position.x, P.position.z, this.kind, this.ref); P.emit('footstep', { surface: this.surface, foot: this.foot, speed: sp, run: sp > 3.5, wet: P.ctx.env.wet, snow: P.ctx.env.snow, x: P.position.x, y: P.position.y, z: P.position.z }); } }
    this.swimT = this.swim ? (this.swimT || 0) + dt : 0; if (this.swimT > 14 && !this.swimHint) { this.swimHint = true; P.toast('Long swim. Press F to fly back to shore'); }
  }
  camera(cam, dt) {
    const P = this.P, p = P.position, S = P.settings, W = P.world, sp = this.speed, sn = Math.sin(P.camYaw), cs = Math.cos(P.camYaw), tp = P.body.on ? 1 : 0;
    ease(this, 'arm', 'armV', tp, 9, dt); if (Math.abs(tp - this.arm) < 0.002) { this.arm = tp; this.armV = 0; }
    // head movement belongs to the eyes: seen from behind it would shake the whole city
    const bob = S.headBob ? this.bobK * S.bobAmount * (1 - this.arm) : 0, a = this.phase * Math.PI, amp = clamp(sp / 6), side = Math.cos(a) * lerp(0.006, 0.012, amp) * bob;
    let x = p.x + cs * side, z = p.z + sn * side, ey = p.y + lerp(EYE, EYEC, this.crouch) + this.stepY + (0.5 - 0.5 * Math.cos(2 * a)) * lerp(0.012, 0.024, amp) * bob;
    if (this.arm > 0.001) {     // over the shoulder: an arm from the head, as long as the walls allow
      const D = (S.thirdDistance + 2.6 * (P.body.seq?.cam || 0)) * this.arm, o = 0.42 * this.arm, L = Math.hypot(D, o), cp = Math.cos(P.camPitch), dx = (cs * o - sn * cp * D) / L, dy = -Math.sin(P.camPitch) * D / L, dz = (sn * o + cs * cp * D) / L;
      const far = (t, wide = 1, X = p.x, Z = p.z) => { const c = Math.cos(t), s = Math.sin(t); return Math.min(L, W.raycast(X, ey, Z, dx * c - dz * s, dy, dx * s + dz * c, L + 0.3, null, wide) - 0.3); }, short = Math.min(1, 0.2 / L), most = Math.max(short, far(0) / L); let to = most;
      for (let i = 0; i < FEEL.length; i++) { const k = i / FEEL.length; to = Math.min(to, lerp(Math.min(far(FEEL[i]), far(-FEEL[i])) / L, 1, k)); } if (sp > 0.5) for (let i = 1; i < 4; i++) { const X = p.x + this.vx * i * 0.1, Z = p.z + this.vz * i * 0.1; if (W.crosses(p.x, p.z, X, Z, ey - 0.1, ey + 0.1)) break; to = Math.min(to, lerp(far(0, 1, X, Z) / L, 1, (i - 1) / 3)); }
      to = Math.max(to, short);      // feel to both sides and ahead, and draw in before a corner gets between instead of jumping when it does
      if (this.reach === undefined) { this.reach = to; this.reachV = 0; } ease(this, 'reach', 'reachV', to, to < this.reach ? 20 : 5, dt);
      if (this.reach > most) { const r = this.reach * L, y = ey + dy * r, top = W.within(p.x + dx * r, p.z + dz * r, y - 0.2, y + 0.2) ? most : Math.max(short, far(0, 3) / L); if (this.reach > top) { this.reach = top; this.reachV = Math.min(0, this.reachV); } }      // behind a wall at once; a column or a kiosk may stand in between while the arm draws in, but the camera is never inside it
      const r = this.reach * L, ce = this.ce ||= { x: 0, y: 0, z: 0 }; x = ce.x = p.x + dx * r; z = ce.z = p.z + dz * r; ce.y = ey + dy * r; W.eye(ce); if (!W.crosses(p.x, p.z, ce.x, ce.z, ce.y - 0.05, ce.y + 0.05)) { x = ce.x; z = ce.z; }
      // looking up brings the camera down to the pavement: it rides over curbs there, beginning a moment before it reaches them
      const here = W.floorAt(x, z, ey, 0.3) + 0.25, next = Math.max(here, W.floorAt(x + this.vx * 0.15, z + this.vz * 0.15, ey, 0.3) + 0.25); if (this.low === undefined || ce.y > Math.max(next, this.low) + 0.3) { this.low = next; this.lowV = 0; } else ease(this, 'low', 'lowV', next, 14, dt);
      ey = Math.max(ce.y, this.low, here - 0.13);
    } else this.reach = this.low = undefined;
    cam.position.set(x, ey, z); cam.rotation.set(P.camPitch, -P.camYaw, Math.cos(a) * 0.001 * bob);
    return S.fov + (S.motionFx ? clamp((sp - 3.5) / 5) * 7 : 0);
  }
}
