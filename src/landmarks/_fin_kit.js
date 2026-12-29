// Financial District kit. Rings are in the street-grid frame (u = grid east, v = grid south) about each tower's centre; y is ABSOLUTE local elevation
// (same numbers as the City of Toronto 3D Massing 2026 sections these plans were cut from).
import * as THREE from 'three';
import { tower, S, F, K, fix, inset, rect } from './_tower_kit.js';
export * from './_tower_kit.js';
export const ROT = -17.83, A = ROT * Math.PI / 180, CO = Math.cos(A), SI = Math.sin(A);
export const world = (c) => ([u, v]) => [c[0] + u * CO - v * SI, c[1] + u * SI + v * CO];
/** landmark definition; d.lights = [[u,v,y,intensity,range,hex?]...], d.signs = [{t,u,v,y,h,face,color,w?}] */
export function fin(d) {
  const W = world([d.x, d.z]), t = tower({ g: 0, rot: ROT, near: 620, ...d, extra: (lib, ctx, g, far) => { if (d.signs) signs(ctx, g, d.signs, far); if (d.lights && !far) lamps(ctx, d.id, W, d.lights); d.extra?.(lib, ctx, g, far); } });
  t.y = 0; return t;
}
const lit = new Set();
function lamps(ctx, id, W, list) {
  if (lit.has(id)) return; lit.add(id);
  ctx.services.when('lighting').then(l => l.addLights?.('fin:' + id, list.map(([u, v, y, i, r, c]) => { const [x, z] = W([u, v]); return { x, y, z, color: c ?? 0xffdcae, intensity: i, range: r, nightOnly: true }; })));
}
/** text signs in plain type: one atlas and one draw call per landmark */
export function signs(ctx, g, list, far) {
  const L = list.filter(s => !far || s.h > 1.5); if (!L.length) return; const RH = 64, cv = document.createElement('canvas'); cv.width = 1024; cv.height = Math.max(64, 2 ** Math.ceil(Math.log2(RH * L.length))); const x = cv.getContext('2d'); x.textBaseline = 'middle';
  const P = [], U = [], C = [], I = [], col = new THREE.Color();
  L.forEach((s, i) => {
    x.font = `${s.weight || 700} 50px ${s.font || 'Helvetica, Arial, sans-serif'}`; x.letterSpacing = (s.ls || 0) + 'px'; x.fillStyle = '#fff'; const w0 = Math.min(1016, x.measureText(s.t).width + 6); x.fillText(s.t, 4, i * RH + RH / 2 + 2, 1016);
    const h = s.h * RH / 38, w = h * w0 / RH, a = { S: 0, E: Math.PI / 2, N: Math.PI, W: -Math.PI / 2 }[s.face] ?? (s.face || 0) * Math.PI / 180, dx = Math.cos(a), dz = -Math.sin(a), b = P.length / 3, v0 = 1 - (i + 1) * RH / cv.height, v1 = 1 - i * RH / cv.height, u1 = (w0 + 4) / 1024; col.set(s.color ?? 0xffffff);
    for (const [k, l, U0, V0] of [[-1, 0, 0, v0], [1, 0, u1, v0], [1, 1, u1, v1], [-1, 1, 0, v1]]) { P.push(s.u + dx * k * w / 2, s.y + (l - .5) * h, s.v + dz * k * w / 2); U.push(U0, V0); C.push(col.r, col.g, col.b, s.glow ?? 1); }
    I.push(b, b + 1, b + 2, b, b + 2, b + 3);
  });
  const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); q.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); q.setAttribute('aC', new THREE.Float32BufferAttribute(C, 4)); q.setIndex(I);
  const tx = new THREE.CanvasTexture(cv); tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 8; const m = new THREE.MeshBasicMaterial({ map: tx, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  m.onBeforeCompile = (s) => { s.uniforms.uNight = ctx.env.uniforms.uNight; s.vertexShader = 'attribute vec4 aC; varying vec4 vSg;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvSg=aC;'); s.fragmentShader = 'uniform float uNight; varying vec4 vSg;\n' + s.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb*=vSg.rgb*mix(.7,mix(.25,2.6,vSg.a),uNight);'); };
  ctx.materials.register(m, { lights: false, shadows: false, wet: false, snow: false }); const o = new THREE.Mesh(q, m); o.renderOrder = 3; o.castShadow = false; g.add(o);
}
/** stone plaza slab: cap at y with a skirt */
export function plaza(T, ring, y, c = 0x8d8b88, layer = 'granite_dark', holes) { T.wall(S.plain(c, layer), ring, y - 1.6, y); T.cap(ring, y, { kind: K.PAVER, layer, c, holes }); }
/** revolving doors / entrance portals along an edge: dark frames, bright glass */
export function doors(T, u, v, face, y, n = 3, c = 0x2a2a2a) {
  if (T.far) return; const h = 2.7, w = 2.2, side = face === 'E' || face === 'W', sg = face === 'S' || face === 'E' ? 1 : -1;
  for (let i = 0; i < n; i++) { const o = (i - (n - 1) / 2) * 3.4, p = side ? [v + o, u] : [u + o, v]; const B = (a0, a1, d0, d1, y0, y1) => side ? T.box(c, u + sg * d0, v + o + a0, u + sg * d1, v + o + a1, y0, y1, 'metal_brushed', '') : T.box(c, u + o + a0, v + sg * d0, u + o + a1, v + sg * d1, y0, y1, 'metal_brushed', '');
    B(-w / 2, -w / 2 + .1, 0, .9, y, y + h); B(w / 2 - .1, w / 2, 0, .9, y, y + h); B(-w / 2, w / 2, 0, .95, y + h, y + h + .22); B(-.04, .04, .1, .75, y, y + h); }
}
/** planter box with clipped hedge */
export function planter(T, u0, v0, u1, v1, y, h = .7, c = 0x77736d) { if (T.far) return; T.box(c, u0, v0, u1, v1, y - .3, y + h, 'granite_dark'); T.box(0x3d5a2c, u0 + .2, v0 + .2, u1 - .2, v1 - .2, y + h, y + h + .55, 'grass'); }
export function bench(T, u, v, y, l = 2.4, along = 0, c = 0x55524e) { if (T.far) return; const a = along ? .25 : l / 2, b = along ? l / 2 : .25; T.box(c, u - a, v - b, u + a, v + b, y + .3, y + .46, 'granite_dark', ''); T.box(c, u - a * .8, v - b * .8, u + a * .8, v + b * .8, y, y + .3, 'granite_dark'); }
/** red aviation lights at the corners of a roof */
export const beacons = (T, pts, y) => { for (const [u, v] of pts) T.lamp(u, v, y); };
/** tapering lattice/pole mast */
export function mast(T, u, v, y0, y1, r = .5, c = 0xd8d8d6, bands) { const n = bands ? 7 : 1; for (let i = 0; i < n; i++) { const a = y0 + (y1 - y0) * i / n, b = y0 + (y1 - y0) * (i + 1) / n, R = (t) => r * (1 - .75 * t); T.column(bands && !(i & 1) ? 0xb23324 : c, u, v, a, b, R(i / n), 'metal_panel', 8, R((i + 1) / n)); } T.lamp(u, v, y1); }
