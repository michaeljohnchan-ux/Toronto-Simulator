// Free flight (drone with inertia), landing glide, cinematic opening and the guided sky tour.
import * as THREE from 'three';
import { clamp, lerp, smoothstep } from '../../core/util.js';
const R = 0.7;

export class Fly {
  constructor(P) { this.P = P; this.v = new THREE.Vector3(); this.want = new THREE.Vector3(); this.gain = 1; this.roll = 0; this.agl = 0; this.near = 99; }
  enter(up) { this.v.set(0, 0, 0); this.lift = up || 0; }
  update(dt, I) {
    const P = this.P, p = P.position, w = P.world;
    if (I.wheel) { this.gain = clamp(this.gain * Math.exp(-I.wheel * 0.22), 0.15, 8); P.toast(`Fly speed ${this.gain.toFixed(1)}x`, 700); } if (I.touch.pinch) this.gain = clamp(this.gain * I.touch.pinch, 0.15, 8);
    this.agl = Math.max(0, p.y - Math.max(w.ground(p.x, p.z), w.wy === w.wy ? w.wy : -1e9));
    const base = clamp(9 + this.agl * 0.55, 9, 420) * this.gain * (I.run ? 3.5 : 1) * (I.crouch && I.run ? 0.5 : 1), sn = Math.sin(P.yaw), cs = Math.cos(P.yaw), cp = Math.cos(P.pitch), sp = Math.sin(P.pitch);
    this.want.set(cs * I.mx + sn * cp * I.mz, sp * I.mz + (I.up ? 0.75 : 0) - (I.down ? 0.75 : 0), sn * I.mx - cs * cp * I.mz); if (this.want.lengthSq() > 1) this.want.normalize(); this.want.multiplyScalar(base);
    if (this.lift > 0) { this.lift -= dt; this.want.y += 7; if (I.moving) this.lift = 0; }
    this.v.lerp(this.want, 1 - Math.exp(-(I.moving ? 2.6 : 3.4) * dt)); if (this.v.lengthSq() < 1e-4) this.v.set(0, 0, 0);
    this.move(dt);
    const yr = clamp(I.lookX / Math.max(dt, 1e-3), -3, 3), side = (cs * this.v.x + sn * this.v.z) / Math.max(20, base); this.roll += ((P.settings.motionFx ? clamp(-yr * 0.05 - side * 0.06, -0.12, 0.12) * clamp(this.v.length() / 30) : 0) - this.roll) * (1 - Math.exp(-3 * dt));
  }
  move(dt) {
    const p = this.P.position, w = this.P.world, v = this.v; let left = dt;
    for (let i = 0; i < 4 && left > 1e-5; i++) {
      const s = v.length(); if (s < 1e-3) break; const L = s * left, dx = v.x / s, dy = v.y / s, dz = v.z / s, hit = w.raycast(p.x, p.y, p.z, dx, dy, dz, L + R);
      if (hit >= L + R) { p.addScaledVector(v, left); left = 0; break; }
      const go = Math.max(0, hit - R); p.x += dx * go; p.y += dy * go; p.z += dz * go; left -= go / s; const vn = v.x * w.rnx + v.y * w.rny + v.z * w.rnz; if (vn < 0) { v.x -= vn * w.rnx; v.y -= vn * w.rny; v.z -= vn * w.rnz; } else break;
    }
    if (w.push(p.x, p.z, R, p.y - 0.4, p.y + 0.4)) { if (w.depth > 6) { p.y = Math.min(p.y + 40 * dt, w.hitRef.y1 + 1.5); } else { p.x = w.px; p.z = w.pz; } }
    const X = 21800, Z0 = -24300, Z1 = 9000; p.x = clamp(p.x, -X, X + 800); p.z = clamp(p.z, Z0, Z1);
    let g = w.ground(p.x, p.z); if (w.wy === w.wy) g = w.wy; g = Math.max(g, w.floorAt(p.x, p.z, p.y, 0.2)) + 1.2; if (p.y < g) { p.y = g; if (v.y < 0) v.y *= -0.05; } if (p.y > 6000) { p.y = 6000; v.y = Math.min(0, v.y); }
  }
  camera(cam) { const P = this.P; cam.position.copy(P.position); cam.rotation.set(P.camPitch, -P.camYaw, this.roll); return P.settings.fov + (P.settings.motionFx ? clamp(this.v.length() / 400) * 10 + (P.input.run && P.input.moving ? 5 : 0) : 0); }
}

/** Camera on a rail: keys = [{p:[x,y,z], look:[x,y,z], t, text?}]. Position uses centripetal Catmull-Rom, time is monotone between keys. */
export class Rail {
  constructor(keys) {
    this.k = keys; this.pos = new THREE.CatmullRomCurve3(keys.map(k => new THREE.Vector3(...k.p)), false, 'centripetal'); this.look = new THREE.CatmullRomCurve3(keys.map(k => new THREE.Vector3(...k.look)), false, 'centripetal'); this.dur = keys[keys.length - 1].t; this.a = new THREE.Vector3(); this.b = new THREE.Vector3();
    const n = keys.length, d = [], m = new Array(n).fill(0); for (let i = 0; i < n - 1; i++) d.push(1 / (keys[i + 1].t - keys[i].t)); for (let i = 1; i < n - 1; i++) m[i] = 2 * d[i - 1] * d[i] / (d[i - 1] + d[i]); m[0] = d[0] * (keys[0].v ?? 1); m[n - 1] = d[n - 2] * (keys[n - 1].v ?? 0); this.m = m;
  }
  at(t) {
    const k = this.k; t = clamp(t, 0, this.dur); let i = 0; while (i < k.length - 2 && t >= k[i + 1].t) i++; this.i = i; const h = k[i + 1].t - k[i].t, s = (t - k[i].t) / h, s2 = s * s, s3 = s2 * s;
    const u = (i * (2 * s3 - 3 * s2 + 1) + (i + 1) * (3 * s2 - 2 * s3) + h * this.m[i] * (s3 - 2 * s2 + s) + h * this.m[i + 1] * (s3 - s2)) / (k.length - 1); this.pos.getPoint(clamp(u), this.a); this.look.getPoint(clamp(u), this.b); return this;
  }
}

/** Where every visit starts: the north lawns of Olympic Island, the whole skyline across the harbour. Chosen because it is light: 40 % of the triangles of South Bay, half of Front Street, and there in half the time
    (node tools/perf-spots.mjs compares places). Do not move it downtown: slow computers never got past loading there. */
export const LANDING = { x: 905, z: 2138, yaw: 342, pitch: 5 };
/** first visit: low over the lake, across the islands, down onto the lawn. Stays out of the city, which is still loading */
export function introKeys(end) {
  const P = [[2050, 34, 3700], [1720, 52, 3130], [1370, 64, 2670], [1080, 46, 2370], [945, 22, 2210]], L = [[300, 120, 0], [260, 130, -100], [240, 140, -200], [240, 140, -250], [240, 140, -280]], T = [0, 4, 7.4, 10.4, 12.6];
  const k = P.map((p, i) => ({ p: [p[0], Math.max(p[1], end.y + 6), p[2]], look: L[i], t: T[i] })), y = end.yaw * Math.PI / 180, q = end.pitch * Math.PI / 180, D = 1800; k.push({ p: [end.x, end.y, end.z], look: [end.x + Math.sin(y) * Math.cos(q) * D, end.y + Math.sin(q) * D, end.z - Math.cos(y) * Math.cos(q) * D], t: 14.6 }); return k;
}
/** short drop-in for returning visitors */
export function dropKeys(end) {
  const y = end.yaw * Math.PI / 180, s = Math.sin(y), c = -Math.cos(y), D = 80, H = 130; const look = [end.x + s * D, end.y + Math.sin(end.pitch * Math.PI / 180) * D, end.z + c * D];
  return [{ p: [end.x - s * 3, end.y + H, end.z - c * 3], look: [end.x + s * 90, end.y, end.z + c * 90], t: 0, v: 0.4 }, { p: [end.x - s * 1.5, end.y + 34, end.z - c * 1.5], look: [end.x + s * 75, end.y + 4, end.z + c * 75], t: 2.6 }, { p: [end.x, end.y, end.z], look, t: 4.4 }];
}
export const TOUR = [
  { p: [900, 160, 1500], look: [100, 170, -100], text: 'Inner Harbour and the skyline' }, { p: [60, 300, 760], look: [-10, 300, 0], text: 'CN Tower, 553 m' }, { p: [-520, 330, 330], look: [-60, 200, 40], text: 'Rogers Centre' }, { p: [-1500, 230, 520], look: [-1000, 40, 250], text: 'Fort York and CityPlace' },
  { p: [-2500, 210, 700], look: [-2100, 10, 1000], text: 'Exhibition Place' }, { p: [-2350, 260, -900], look: [-1200, 60, -900], text: 'West Queen West' }, { p: [-1700, 260, -2600], look: [-1000, 40, -2500], text: 'Kensington Market and Spadina' }, { p: [-1500, 230, -3500], look: [-1886, 90, -3900], text: 'Casa Loma' },
  { p: [-650, 230, -3350], look: [-640, 40, -2700], text: 'Royal Ontario Museum and Bloor Street' }, { p: [-300, 220, -2450], look: [-150, 60, -1900], text: "Queen's Park" }, { p: [250, 340, -1950], look: [330, 60, -1200], text: 'City Hall and the Financial District' }, { p: [1250, 330, -1500], look: [600, 100, -900], text: 'Yonge and Dundas' },
  { p: [2350, 210, -1500], look: [2150, 20, -900], text: 'Distillery District and the Don' }, { p: [2300, 190, 0], look: [1300, 120, -400], text: 'St. Lawrence and the Port Lands' }, { p: [1700, 150, 1500], look: [300, 150, 0], text: 'Toronto Islands' }, { p: [900, 160, 1500], look: [100, 170, -100], text: '' },
].map((k, i) => ({ ...k, t: i * 11, v: 1 }));

export class Cinematic {
  constructor(P) { this.P = P; this.rail = null; this.t = 0; }
  play(keys, { loop = false, onEnd = null, name = 'intro' } = {}) { this.rail = new Rail(keys); this.t = 0; this.loop = loop; this.onEnd = onEnd; this.name = name; this.said = -1; this.rate = 0; this.blend = 0; this.from = this.P.camera.position.clone(); this.fromQ = this.P.camera.quaternion.clone(); this.e = new THREE.Euler(0, 0, 0, 'YXZ'); this.q = new THREE.Quaternion(); this.ly = undefined; this.roll = 0; this.hold = 0; }
  /** true while playing */
  update(dt, cam, soft = true) {
    const r = this.rail; if (!r) return false; const P = this.P; this.rate += (1 - this.rate) * (1 - Math.exp(-1.5 * dt)); this.t += dt * this.rate; if (this.t >= r.dur) { if (this.loop) this.t %= r.dur; else { const f = this.onEnd; this.rail = null; f?.(); return false; } }
    r.at(this.t); const a = r.a, b = r.b, dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, yaw = Math.atan2(dx, -dz), pitch = Math.atan2(dy, Math.hypot(dx, dz)); if (this.name === 'tour' && r.i !== this.said) { this.said = r.i; if (r.k[r.i].text) P.toast(r.k[r.i].text, 5000); }
    let d = this.ly === undefined ? 0 : yaw - this.ly; d = Math.atan2(Math.sin(d), Math.cos(d)); this.ly = yaw; this.roll += ((P.settings.motionFx ? clamp(-d / Math.max(dt, 1e-3) * 0.35, -0.16, 0.16) * smoothstep(r.dur, r.dur - 3, this.loop ? 0 : this.t) : 0) - this.roll) * (1 - Math.exp(-1.6 * dt));
    this.e.set(pitch, -yaw, this.roll); this.q.setFromEuler(this.e); this.blend = soft ? Math.min(1, this.blend + dt / 2.5) : 1; const s = smoothstep(0, 1, this.blend);
    cam.position.lerpVectors(this.from, a, s); cam.quaternion.slerpQuaternions(this.fromQ, this.q, s); this.yaw = yaw; this.pitch = pitch; return true;
  }
}
export { lerp };
