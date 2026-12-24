// Public vehicle API (player and transit may import this file).
//   createVehicle(ctx, type='sedan', color=0x8a8f94) -> {
//     object    THREE.Group. Origin on the ground midway between the axles. Forward = -Z (object.rotation.y = -yaw, same convention as the camera), +X = right.
//     wheels[]  Object3D per wheel [FL, FR, RL, RR]: rotation.y = steer, rotation.x = -distance/radius (use setWheels())
//     dims      {length,width,height,wheelbase,track,wheelRadius,cgHeight}
//     seat      THREE.Vector3, driver's eye point in object space (left-hand drive)
//     interior  Object3D, detailed first-person cabin; setInterior(true) shows it and hides what would block the view
//     setSteer(rad) (+ = left, front wheels + steering wheel), setBrake(0..1), setWheels(distanceMetres), setPose(pitch, roll) body sway in radians
//     setLights({head:0..2, left, right, hazard, reverse, beacon}), setGauges({speed km/h, rpm 0..1, gear:'D'}), update(dt), dispose() }
// The object is returned at once; its detailed geometry streams in a moment later.
import * as THREE from 'three';
export const VEHICLE_TYPES = {
  sedan: { length: 4.82, width: 1.84, height: 1.45, wheelbase: 2.82, track: 1.58, wheelRadius: 0.335 },
  hatch: { length: 4.3, width: 1.79, height: 1.47, wheelbase: 2.64, track: 1.54, wheelRadius: 0.32 },
  suv: { length: 4.62, width: 1.86, height: 1.69, wheelbase: 2.69, track: 1.6, wheelRadius: 0.36 },
  suvL: { length: 5.05, width: 1.99, height: 1.79, wheelbase: 2.95, track: 1.7, wheelRadius: 0.39 },
  pickup: { length: 5.89, width: 2.03, height: 1.95, wheelbase: 3.69, track: 1.73, wheelRadius: 0.41 },
  minivan: { length: 5.17, width: 1.99, height: 1.75, wheelbase: 3.06, track: 1.72, wheelRadius: 0.36 },
  van: { length: 5.53, width: 2.06, height: 2.5, wheelbase: 3.3, track: 1.74, wheelRadius: 0.36 },
};
const box = (g, m, x, y, z, w, h, d) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.castShadow = true; g.add(o); return o; };
export function createVehicle(ctx, type = 'sedan', color = 0x8a8f94) {
  const d = { cgHeight: 0.55, ...(VEHICLE_TYPES[type] || VEHICLE_TYPES.sedan) }, reg = (m) => ctx.materials.register(m), object = new THREE.Group(), body = new THREE.Group(), interior = new THREE.Group(); object.add(body); body.add(interior);
  const M = (c, r, me, e) => reg(new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: me, emissive: e || 0 }));
  const paint = M(color, 0.35, 0.3), dark = M(0x15171a, 0.8, 0), glass = M(0x0c1114, 0.05, 0.4), chrome = M(0xb8bcc0, 0.25, 1), head = M(0xffffff, 0.2, 0, 0xfff2dd), tail = M(0x770808, 0.3, 0, 0xff1505), amb = M(0x884400, 0.3, 0, 0xff8800);
  head.emissiveIntensity = tail.emissiveIntensity = amb.emissiveIntensity = 0;
  const L = d.length, W = d.width, H = d.height, by = H * 0.6;
  box(body, paint, 0, 0.28 + (by - 0.28) / 2, 0, W, by - 0.28, L * 0.98); const cab = box(body, glass, 0, by + (H - by) / 2 - 0.02, L * 0.06, W * 0.82, H - by, L * 0.5), roof = box(body, paint, 0, H - 0.03, L * 0.08, W * 0.78, 0.06, L * 0.4);
  box(body, dark, 0, 0.32, 0, W * 1.01, 0.18, L); for (const s of [-1, 1]) { box(body, head, s * W * 0.36, by * 0.82, -L * 0.492, W * 0.2, 0.13, 0.04); box(body, tail, s * W * 0.38, by * 0.9, L * 0.492, W * 0.18, 0.14, 0.04); }
  const amL = box(body, amb, -W * 0.48, by * 0.8, -L * 0.48, 0.05, 0.08, 0.1), amR = box(body, amb.clone(), W * 0.48, by * 0.8, -L * 0.48, 0.05, 0.08, 0.1); reg(amR.material);
  const wheels = []; for (const z of [-d.wheelbase / 2, d.wheelbase / 2]) for (const x of [-d.track / 2, d.track / 2]) { const p = new THREE.Group(); p.rotation.order = 'YXZ'; p.position.set(x, d.wheelRadius, z); const t = new THREE.Mesh(new THREE.CylinderGeometry(d.wheelRadius, d.wheelRadius, 0.22, 24).rotateZ(Math.PI / 2), dark), r = new THREE.Mesh(new THREE.CylinderGeometry(d.wheelRadius * 0.65, d.wheelRadius * 0.65, 0.23, 10).rotateZ(Math.PI / 2), chrome); p.add(t, r); object.add(p); wheels.push(p); }
  const seat = new THREE.Vector3(-W * 0.2, H * 0.81, L * 0.06), wheel = new THREE.Mesh(new THREE.TorusGeometry(0.185, 0.016, 10, 32), dark); wheel.position.set(seat.x, H * 0.62, seat.z - 0.48); wheel.rotation.x = -0.45; interior.add(wheel); box(interior, dark, 0, H * 0.55, seat.z - 0.85, W * 0.85, 0.25, 0.5); interior.visible = false;
  let t = 0, l = {}, brake = 0; const apply = () => { const on = Math.floor(t * 2.8) % 2 === 0; head.emissiveIntensity = (l.head || 0) * 4; tail.emissiveIntensity = brake * 5 + (l.head ? 0.8 : 0); amL.material.emissiveIntensity = (l.left || l.hazard) && on ? 5 : 0; amR.material.emissiveIntensity = (l.right || l.hazard) && on ? 5 : 0; };
  return {
    object, body, wheels, dims: d, seat, interior, type, setSteer(a) { wheels[0].rotation.y = wheels[1].rotation.y = a; wheel.rotation.z = a * 12; }, setBrake(b) { brake = b; apply(); }, setLights(o) { l = { ...l, ...o }; apply(); }, setWheels(dist) { for (const w of wheels) w.rotation.x = -dist / d.wheelRadius; },
    setPose(p, r) { body.rotation.x = p; body.rotation.z = r; }, setInterior(v) { interior.visible = v; cab.visible = roof.visible = !v; }, setGauges() { }, update(dt) { t += dt; apply(); }, dispose() { object.removeFromParent(); object.traverse(o => { o.geometry?.dispose(); o.material?.dispose?.(); }); },
  };
}
