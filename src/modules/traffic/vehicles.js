// Public vehicle API (player and transit may import this file).
//   createVehicle(ctx, type='sedan', color=0x8a8f94) -> {
//     object    THREE.Group. Origin on the ground midway between the axles. Forward = -Z (object.rotation.y = -yaw, same convention as the camera), +X = right.
//     wheels[]  Object3D per wheel [FL, FR, RL, RR]: rotation.y = steer, rotation.x = -distance/radius (use setWheels())
//     dims      {length,width,height,wheelbase,track,wheelRadius,cgHeight}
//     seat      THREE.Vector3, driver's eye point in object space (left-hand drive)
//     interior  Object3D: seats, dash, steering wheel, gauges. Always drawn, so the driver and the cabin show from outside; showCabin(false) hides it (a car left far behind). setInterior(true) = the camera is in the cockpit
//     door(k)   driver's door (front left), 0 closed .. 1 = 65 degrees open. The first call with k > 0 makes the parts; a closed door costs nothing.
//     doorPose  {hinge:[x,y,z], handle:[x,y,z] (door closed), stand:[x,z] where a person stands to open it and get in, angle: radians at k = 1 (the door turns by -k*angle about +Y at the hinge)}, object space
//     hip       [x,y,z] middle between the hip joints of the seated driver
//     wheel     {p:[x,y,z] centre of the steering wheel, radius, tilt: radians, rotation.x = -tilt} (wheels[] are the road wheels)
//     seatFeet  {hip, wheel, feet:[left ankle, right ankle], recline: radians, floor: height of the cabin floor, roof: height of the lining above the head}
//     setSteer(rad) (+ = left, front wheels + steering wheel), setBrake(0..1), setWheels(distanceMetres), setPose(pitch, roll) body sway in radians
//     setLights({head:0..2, left, right, hazard, reverse, beacon}), setGauges({speed km/h, rpm 0..1, gear:'D'}), update(dt), dispose() }
import * as THREE from 'three';
import { buildVehicle, cockpit, lined, WHEEL, RECLINE } from './shape.js';
import { Batch, Blobs, vehicleMaterials } from './render.js';
import { TYPES } from './types.js';
import { vehicleMaterial } from './material.js';
export { VEHICLE_TYPES } from './dims.js';

/** the player's windows are less tinted than those of the traffic: the driver has to show from outside */
let pane = null; function clearGlass(ctx) { if (pane) return pane; const m = pane = vehicleMaterial(ctx, { glass: true }), f = m.onBeforeCompile, k = m.customProgramCacheKey; m.onBeforeCompile = (s, r) => { f.call(m, s, r); s.fragmentShader = s.fragmentShader.replace('mix(.46,.72,', 'mix(.26,.5,'); }; m.customProgramCacheKey = () => k.call(m) + '|clear'; return m; }
/** speedometer drawn on a small canvas */
function gauges() { const c = document.createElement('canvas'); c.width = 512; c.height = 192; const g = c.getContext('2d'), t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; let key = ''; const draw = (sp, rpm, gear) => { sp = Math.round(Math.abs(sp)); const k = sp + '|' + Math.round(rpm * 60) + gear; if (k === key) return; key = k; g.fillStyle = '#05070a'; g.fillRect(0, 0, 512, 192); const dial = (x, f, lab, n, max) => { g.lineWidth = 3; g.strokeStyle = '#2c3a48'; g.beginPath(); g.arc(x, 104, 76, 2.4, 7.02); g.stroke(); g.fillStyle = '#c9d4de'; g.font = '15px Arial'; g.textAlign = 'center'; for (let i = 0; i <= n; i++) { const a = 2.4 + i / n * 4.62; g.fillText(String(Math.round(i / n * max)), x + Math.cos(a) * 58, 109 + Math.sin(a) * 58); } const a = 2.4 + Math.min(1, f) * 4.62; g.strokeStyle = '#ff5a3c'; g.lineWidth = 5; g.beginPath(); g.moveTo(x, 104); g.lineTo(x + Math.cos(a) * 66, 104 + Math.sin(a) * 66); g.stroke(); g.font = '13px Arial'; g.fillText(lab, x, 172); }; dial(110, sp / 220, 'km/h', 11, 220); dial(402, rpm, 'x1000', 7, 7); g.fillStyle = '#eef4fa'; g.font = 'bold 54px Arial'; g.fillText(String(sp), 256, 104); g.font = 'bold 26px Arial'; g.fillText(gear, 256, 146); t.needsUpdate = true; }; draw(0, 0.12, 'P'); return { t, draw }; }

export function createVehicle(ctx, type = 'sedan', color = 0x8a8f94) {
  if (!TYPES[type]) type = 'sedan'; const D = TYPES[type], d = { cgHeight: 0.55, ...D }, K = cockpit(type, D), object = new THREE.Group(), body = new THREE.Group(), interior = new THREE.Group(), M = { ...vehicleMaterials(ctx), glass: clearGlass(ctx) }, G = buildVehicle(type, D, 2, { player: true }); object.name = 'vehicle:' + type; object.add(body); body.add(interior); object.rotation.order = 'YXZ';
  const b = new Batch(body, G.body, M.close, { shadow: true, glass: G.glass, glassMat: M.glass }), blob = new Blobs(ctx, object); blob.begin(); blob.push(0, 0, 0, 0, D.width, D.length, 0); blob.end(); if (typeof color !== 'number') color = new THREE.Color(color).getHex();
  // cabin: one mesh, the steering wheel and the gauges; nothing in it takes rain or snow
  const A = G.parts, reg = (m) => ctx.materials.register(m, { wet: false, snow: false }), stuff = reg(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82 })), ga = typeof document === 'undefined' ? null : gauges(), scr = new THREE.MeshBasicMaterial({ map: ga?.t, toneMapped: true }), black = new THREE.MeshBasicMaterial({ color: 0x07131d }), [wx, wy, wz] = K.wheel, add = (g, m, x, y, z, p = interior) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.receiveShadow = m === stuff; p.add(o); return o; }, inside = (T) => lined(T, K.floor, wy);
  add(inside(A.cabin()), stuff, 0, 0, 0); const sw = new THREE.Group(); sw.position.set(wx, wy, wz); sw.rotation.x = -WHEEL.tilt; interior.add(sw); const rim = add(lined(A.wheel(), -9, -8), stuff, 0, 0, 0, sw);
  add(new THREE.PlaneGeometry(0.36, 0.135), scr, wx, wy + 0.053, wz - 0.17).rotation.x = -0.3; add(new THREE.PlaneGeometry(0.265, 0.148), black, 0.02, wy + 0.031, wz - 0.109).rotation.x = -0.18;
  const wheel = { p: K.wheel, ...WHEEL };
  // driver's door: cut out of the skin when it opens for the first time
  const sway = new THREE.Group(), hinge = new THREE.Group(), leaf = new THREE.Group(), ANGLE = 65 * Math.PI / 180; body.add(sway); let dr = null, dk = 0; const makeDoor = () => { const p = A.door(), H = A.hinge; sway.add(hinge); hinge.position.set(...H); leaf.position.set(-H[0], -H[1], -H[2]); hinge.add(leaf); dr = { p, leaf: new Batch(leaf, p.skin, M.close, { shadow: true, glass: p.glass, glassMat: M.glass }), jamb: new Batch(sway, p.jamb, M.close, { shadow: false }) }; add(inside(p.trim), stuff, 0, 0, 0, leaf); add(inside(p.rubber), stuff, 0, 0, 0); };
  const cut = () => { const open = dk > 0; for (const [m, n] of [[b.mesh, A.nBody], [b.gm, A.nGlass]]) m?.geometry.setDrawRange(0, open ? n : Infinity); for (const q of [dr.leaf, dr.jamb]) for (const m of [q.mesh, q.gm]) if (m) m.visible = open; hinge.rotation.y = -ANGLE * dk; };
  const x = D.width / 2 - 0.15, wheels = [[-x, -1], [x, -1], [-x, 1], [x, 1]].map(([a, s]) => { const o = new THREE.Object3D(); o.rotation.order = 'YXZ'; o.position.set(a, D.wheelRadius, s * D.wheelbase / 2); object.add(o); return o; });
  let t = 0, inCockpit = false, l = {}, brake = 0, spin = 0, steer = 0, bt = 0, br = 0; const code = (D.livery || 0) + (color % 997) / 1000, draw = () => { const on = t % 0.72 < 0.38; let m = 0; if (l.head) m |= 1 | 2; m |= 1024; if (brake > 0.02) m |= 4; if ((l.left || l.hazard) && on) m |= 8; if ((l.right || l.hazard) && on) m |= 16; if (l.reverse) m |= 32; if (l.beacon) m |= t * 3.2 % 1 < 0.5 ? 64 : 128; if (l.sign ?? (D.livery && l.head)) m |= 256; b.n = 0; b.push(0, 0, 0, 0, bt, br, color, m, spin, steer, code); b.end(); if (dr) { for (const q of [dr.leaf, dr.jamb]) { q.n = 0; q.push(0, 0, 0, 0, 0, 0, color, m, 0, 0, code); q.end(); } cut(); } }; draw();
  return {
    object, body, wheels, dims: d, seat: new THREE.Vector3(...K.eye), interior, type, color,
    doorPose: { hinge: A.hinge, handle: A.handle, stand: [-D.width / 2 - 0.5, K.s1 + K.z0 + 0.1], angle: ANGLE }, hip: K.hip, wheel, seatFeet: { hip: K.hip, wheel, feet: K.feet, recline: RECLINE, roof: K.roof, floor: K.floor },
    door(k) { k = Math.min(1, Math.max(0, k || 0)); if (k === dk) return; const was = dk; dk = k; if (!dr) { makeDoor(); draw(); } else if (was > 0 && k > 0) hinge.rotation.y = -ANGLE * k; else cut(); }, showCabin(v) { interior.visible = v || inCockpit; },
    setSteer(a) { steer = a; wheels[0].rotation.y = wheels[1].rotation.y = a; rim.rotation.z = a * 11; draw(); }, setBrake(v) { brake = v; draw(); }, setLights(o) { l = { ...l, ...o }; draw(); }, setWheels(dist) { spin = dist / D.wheelRadius % (Math.PI * 2); for (const w of wheels) w.rotation.x = -spin; draw(); },
    setPose(p, r) { bt = p; br = r; interior.rotation.set(p, 0, r); sway.rotation.set(p, 0, r); draw(); }, setInterior(v) { inCockpit = !!v; if (v) interior.visible = true; }, setGauges(o = {}) { ga?.draw(o.speed || 0, o.rpm ?? 0.15, String(o.gear ?? 'D')); }, update(dt) { t += dt; if (l.left || l.right || l.hazard || l.beacon) draw(); },
    dispose() { object.removeFromParent(); for (const q of [b, dr?.leaf, dr?.jamb]) for (const m of [q?.mesh, q?.gm]) m?.geometry.dispose(); for (const g of [G.body, G.glass, dr?.p.skin, dr?.p.glass, dr?.p.jamb]) g?.dispose(); for (const g of [interior, sway]) g.traverse(o => o.geometry?.dispose()); for (const m of [stuff, scr, black]) m.dispose(); ga?.t.dispose(); },
  };
}
