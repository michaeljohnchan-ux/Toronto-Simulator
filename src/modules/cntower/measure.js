// CN Tower: the measured shape every part shares. Local metres: x and z from the tower's axis (world = local + AXIS), y above the lake.
// From the 1 m city lidar: axis (-2.48, -2.48), legs pointing 75.4 / 195.4 / 315.4 degrees (x toward z), 30 m reach at grade, EdgeWalk ledge y 355, main roof 364.4, SkyPod 445-454, tip 554.
export const AXIS = [-2.48, -2.48], GRADE = 4.4, TOP = 554, D2R = Math.PI / 180, LEG = [75.4, 195.4, 315.4].map(d => d * D2R), SHAFT_TOP = 333, ROOF = 364.4, SKYPOD = [441, 456];
export const mix = (a, b, t) => a + (b - a) * Math.min(1, Math.max(0, t));
// The legs' reach is solved from the outlines in five photos together with their cameras (about 1 px left over in four of them), and agrees with the lidar where that sees the legs (27.6 m at y 17, 29 m at y 9).
/** the shaft at height y: rt, tw = reach and half width of a leg's tip; rr, rw = reach and half width where the leg leaves the core; va, vw = distance of the valley face from the axis and its half width */
export function shaft(y) {
  const h = Math.max(0, y - GRADE), t = h / 326, q = Math.pow(Math.max(0, 1 - h / 331), 1.88), rr = mix(8.25, 6.4, t), rw = mix(4.4, 3.5, t), a = Math.hypot(rr, rw), hv = Math.PI / 3 - Math.atan2(rw, rr);
  return { rt: 13.485 - 5.76 * Math.min(1, t) + 15.19 * q + Math.exp(-h / 7), tw: mix(3.9, 3.5, t), rr, rw, va: a * Math.cos(hv), vw: a * Math.sin(hv) };
}
/** plain outline of the shaft at height y, 12 points [x, z] */
export function outline(y) { const s = shaft(y), P = []; for (const d of LEG) { const c = Math.cos(d), q = Math.sin(d); for (const [a, b] of [[s.rr, -s.rw], [s.rt, -s.tw], [s.rt, s.tw], [s.rr, s.rw]]) P.push([c * a - q * b, q * a + c * b]); } return P; }
/** upper shaft between the main roof and the SkyPod: distance of its six faces from the axis (the first faces a leg) */
export const upperApothem = (y) => mix(7.15, 5.3, (y - 340) / 105);
