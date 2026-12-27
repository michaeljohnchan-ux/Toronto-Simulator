// What the body does on a bicycle, at the wheel and on the way in and out. Everything in the model space of people/avatar.js: a vehicle's object space turned about y (x and z change sign).
import { clamp, lerp } from '../../core/util.js';
export const v2m = (a) => [-a[0], a[1], -a[2]];
const S = (a, b, t) => { t = clamp((t - a) / (b - a)); return t * t * (3 - 2 * t); }, mix = (a, b, k) => a.map((v, i) => lerp(v, b[i], k)), add = (a, x, y, z) => [a[0] + x, a[1] + y, a[2] + z];
/** a point moving through keys [[t, [x,y,z]], ...], eased between them */
const keys = (K, t) => { if (t <= K[0][0]) return K[0][1]; for (let i = 1; i < K.length; i++) if (t < K[i][0]) return mix(K[i - 1][1], K[i][1], S(K[i - 1][0], K[i][0], t)); return K[K.length - 1][1]; };

// ---- bicycle
const SADDLE = 0.93, HIP = [0, SADDLE + 0.115, -0.3];
/** hands follow the bars, feet the pedals; down: 0..1 left foot on the ground */
export function bikePose(b, down, thr) {
  const f = -b.dims.wheelbase / 2, st = -b.st, bars = (s) => { const x = s * 0.315, z = 0.425, c = Math.cos(st), n = Math.sin(st); return v2m([x * c + z * n, 1.135, f - x * n + z * c]); };
  const ped = (s) => v2m([s * 0.15, 0.29 + s * 0.165 * Math.cos(b.ped), 0.1 - s * 0.165 * Math.sin(b.ped)]), foot = (s) => { const p = ped(s), a = Math.sin(b.ped + (s > 0 ? 0 : Math.PI)); return { p: add(p, 0, 0.105, -0.1), pitch: 0.16 - 0.2 * a, out: 0.12 }; };
  const hand = (s) => { const p = bars(s); return { p: add(p, 0, 0.035, -0.075), dir: [p[0] > 0 ? -0.12 : 0.12, -0.32, 1], out: 0.25 }; }, L = foot(-1), sp = Math.abs(b.v), lean = 0.3 + clamp(sp / 11) * 0.22 + (thr > 0 ? 0.05 : 0);
  if (down > 0) { L.p = mix(L.p, [0.3, 0.085, -0.1], down); L.pitch *= 1 - down; } const sway = thr > 0 ? Math.sin(b.ped) * 0.012 : 0;
  return { place: [0, 0, 0, 0], sit: 0.55, hips: [HIP[0] + sway + down * 0.05, HIP[1] - down * 0.035, HIP[2] + down * 0.05], lean: lean * (1 - down * 0.45), look: [clamp(-b.st * 1.4 - b.r * 0.35, -0.8, 0.8), -lean * 0.12], footL: L, footR: foot(1), handL: hand(-1), handR: hand(1) };
}
/** getting on, u 0..1: hands to the bars, right leg over the back, down on the saddle. Played backwards to get off */
export function mountPose(b, u) {
  const P = bikePose(b, 1, 0), x = 0.46, w = S(0, 0.22, u), over = S(0.55, 0.85, u), hipY = b.hipY || 0.98, R = keys([[0.22, [x - 0.1, 0.085, -0.12]], [0.38, [x + 0.05, 0.62, -0.72]], [0.52, [0.08, 1.12, -0.98]], [0.66, [-0.26, 0.82, -0.6]], [0.84, P.footR.p]], u);
  P.place = [lerp(x, 0, over), 0, lerp(-0.1, -0.12, over), 0]; P.sit = 0.55 * over; P.hips = keys([[0, [x, hipY - 0.01, -0.12]], [0.3, [x - 0.03, hipY - 0.03, -0.14]], [0.56, [0.14, hipY + 0.05, -0.2]], [0.9, P.hips]], u); P.hipsW = w; P.lean = lerp(0.1, 0.42, S(0, 0.3, u)) + 0.2 * S(0.25, 0.45, u) * (1 - S(0.5, 0.8, u)) - 0.2 * over; P.look = [0, 0.15 * (1 - over)];
  P.footR = { p: R, pitch: 0.5 * S(0.22, 0.34, u) * (1 - S(0.6, 0.84, u)), w: S(0.15, 0.24, u), out: 0.5 * S(0.3, 0.5, u) * (1 - S(0.7, 0.9, u)) }; P.footL = { ...P.footL, p: mix([x + 0.08, 0.085, -0.1], P.footL.p, over), w }; P.handL.w = P.handR.w = w; return P;
}

// ---- car
/** the points a body needs, from createVehicle()'s doorPose/hip/wheel, or guessed from the driver's eye point */
export function cabin(c) {
  if (c.cab) return c.cab; const v = c.veh, d = c.dims, s = v.seat, e = s ? [s.x, s.y, s.z] : [-0.38, d.height * 0.78, -0.1], hip = v2m(Array.isArray(v.hip) ? v.hip : v.hip?.p || [e[0], e[1] - 0.66, e[2] + 0.12]), wh = v.wheel?.c || v.wheel?.p || (Array.isArray(v.wheel) ? v.wheel : null) || [e[0], e[1] - 0.34, e[2] - 0.42], D = v.doorPose || {}, W = d.width / 2, r = v.wheel?.r || v.wheel?.radius || 0.18;
  const A = (p) => Array.isArray(p) ? p : p && [p.x, p.y, p.z], hinge = v2m(A(D.hinge) || [-W, 0.8, e[2] - 0.75]), handle = v2m(A(D.handle) || [-W - 0.03, 0.95, e[2] + 0.25]), st = D.stand ? [-D.stand[0], 0, -D.stand[D.stand.length - 1]] : [W + 0.55, 0, hip[2] + 0.1]; return c.cab = { hip, wheel: v2m(wh), r, hinge, handle, stand: st, sill: W - 0.08, angle: D.angle || 1.13, floor: v.seatFeet?.floor ?? hip[1] - 0.32, feet: v.seatFeet?.feet?.map(f => v2m(A(f))), roof: v.seatFeet?.roof, bus: d.height > 2.4 };
}
/** seated at the wheel; steer -1..1 (+ = right) */
export function drivePose(c, steer = 0, look = 0, brake = 0, thr = 0) {
  const K = cabin(c), a = clamp(steer * 2.6, -1.9, 1.9), h = (s) => { const q = (s > 0 ? 0.25 : Math.PI - 0.25) - clamp(a, -0.9, 0.9), x = Math.cos(q) * K.r, y = Math.sin(q) * K.r; return { p: add(K.wheel, x + s * 0.02, y * 0.9 - 0.02, -y * 0.35 - 0.095), dir: [-s * 0.35, 0.25, 1], out: 0.1 }; }, H = K.hip, f = (s, on) => ({ p: K.feet ? add(K.feet[s > 0 ? 0 : 1], 0, 0, on * 0.03) : [H[0] + s * 0.11, K.floor + 0.1, H[2] + 0.66 + on * 0.03], pitch: -0.55 + on * 0.25, out: 0.12 });
  return { place: [H[0], K.floor, H[2], 0], sit: 1, hips: H, lean: -0.32, look: [look, 0.02], footL: f(1, 0), footR: f(-1, Math.max(brake, thr)), handL: h(1), handR: h(-1) };
}
/** opening of the driver's door while getting in, 0..1 */
export const doorAt = (u) => S(0.1, 0.3, u) * (1 - S(0.76, 0.94, u));
/** getting in, u 0..1: hand to the handle, door, right leg and hips in, left leg, door shut, hands to the wheel. Played backwards to get out */
export function enterPose(c, u, k = doorAt(u)) {
  const K = cabin(c), P = drivePose(c), st = K.stand, H = K.hip, hipY = 0.98, th = k * K.angle, dx = K.handle[0] - K.hinge[0], dz = K.handle[2] - K.hinge[2], hx = K.hinge[0] + dx * Math.cos(th) - dz * Math.sin(th), hz = K.hinge[2] + dx * Math.sin(th) + dz * Math.cos(th), inn = S(0.36, 0.62, u);
  const at = keys([[0, [st[0], 0, st[2]]], [0.14, [st[0], 0, st[2]]], [0.3, [st[0] + 0.2, 0, st[2] - 0.12]], [0.42, [K.sill + 0.34, 0, H[2] + 0.12]]], u), yaw = lerp(-Math.PI / 2 - 0.1, 0, S(0.26, 0.56, u)), gR = [at[0] - 0.08, 0.085, at[2]], gL = [at[0] + 0.1, 0.085, at[2] + 0.1], w = S(0.3, 0.38, u);
  P.sit = inn; P.place = [lerp(at[0], H[0], inn), lerp(0, K.floor, inn), lerp(at[2], H[2], inn), yaw]; const up = K.sill + 0.05;
  P.hips = keys([[0.34, [at[0], hipY, at[2]]], [0.5, [lerp(up, H[0], 0.35), Math.max(H[1] + 0.12, 0.62), H[2] + 0.03]], [0.64, H]], u); P.hipsW = w; P.lean = 0.85 * S(0.32, 0.46, u) * (1 - S(0.5, 0.68, u)) - 0.32 * S(0.6, 0.75, u); P.look = [0.35 * S(0.66, 0.76, u) * (1 - S(0.88, 1, u)), 0.1 * (1 - inn)];
  P.footR = { p: keys([[0.34, gR], [0.43, [up, K.floor + 0.32, H[2] + 0.42]], [0.54, P.footR.p]], u), pitch: -0.4 * inn, w, out: 0.1 }; P.footL = { p: keys([[0.52, gL], [0.61, [up, K.floor + 0.34, H[2] + 0.5]], [0.72, P.footL.p]], u), pitch: -0.4 * S(0.55, 0.72, u), w, out: 0.25 };
  const hold = S(0.02, 0.1, u) * (1 - S(0.3, 0.37, u)), shut = S(0.68, 0.77, u) * (1 - S(0.92, 0.99, u)), wh = S(0.9, 1, u), ix = K.hinge[0] + (dz * -0.62) * Math.sin(th) - 0.09, iz = K.hinge[2] + dz * 0.62 * Math.cos(th), LW = P.handL, RW = P.handR;
  P.handR = u < 0.5 ? { p: [hx + 0.07, K.handle[1] + 0.02, hz - 0.02], dir: [-1, -0.1, 0.2], w: hold } : { ...RW, w: S(0.6, 0.72, u) }; P.handL = shut > wh || u < 0.92 ? { p: [ix, K.handle[1] - 0.02, iz], dir: [0.5, 0, 1], w: shut } : { ...LW, w: wh }; return P;
}
