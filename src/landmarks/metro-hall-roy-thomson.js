// Roy Thomson Hall (Arthur Erickson, 1982), the Royal Alexandra (John M. Lyle, 1907) and the Princess of Wales Theatre (Peter Smith, 1993). Plans from OSM, heights from lidar. y = 0 is the lake.
import * as THREE from 'three';
import { Frame, rect, concrete, nightLights } from './_civic_lib.js';
import { Kit, stone, glass } from './_midtown_kit.js';
const W = (F, u, y, v, r, c, i) => { const [x, z] = F.w([u, v]); return [x, y, z, r, c, i]; };
function sign(lib, text, { font = '600 96px Georgia, serif', ls = 10, color = '#fff', glow = .8, metal = 0, w = 1024 } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = 128; const g = c.getContext('2d'); g.clearRect(0, 0, w, 128); g.font = font; if ('letterSpacing' in g) g.letterSpacing = ls + 'px'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = color; g.fillText(text, w / 2, 68, w - 20);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; const m = new THREE.MeshStandardMaterial({ map: t, alphaTest: .35, roughness: .5, metalness: metal, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: glow }); return lib.ctx.materials.register(m, { snow: false });
}
const label = (b, k, u, y, v, w, h) => b.quad(k, [u - w / 2, y, v], [u + w / 2, y, v], [u + w / 2, y + h, v], [u - w / 2, y + h, v], [[0, 0], [1, 0], [1, 1], [0, 1]]);
const warm = { color: 0xffd9a0, k: .3, y: 10, h: 14 };

// ---------- Roy Thomson Hall: a leaning drum of mirror glass in a steel diamond net
const RF = new Frame(47, -452, 17.5), CU = -.7, CV = -.2, PRO = [[15, 35.1], [16.6, 34.9], [21, 32.6], [25.5, 29.9], [30, 27], [34.2, 24.1], [36.2, 23.4]], ring = (r, n) => Array.from({ length: n }, (_, i) => [CU + Math.cos(i / n * 2 * Math.PI) * r, CV + Math.sin(i / n * 2 * Math.PI) * r]), RY = [15.2, 18.3, 21.4, 24.5, 27.6, 30.7, 33.8, 36];
const rad = (y) => { for (let i = 1; i < PRO.length; i++) if (y <= PRO[i][0]) { const [a, r] = PRO[i - 1], [c, s] = PRO[i]; return r + (s - r) * (y - a) / (c - a); } return PRO.at(-1)[1]; };
function drum(b) {
  const N = b.lod ? 36 : 54, Y = b.lod ? [15, 25.5, 36] : RY, p = (i, y) => { const t = i / N * 2 * Math.PI, r = rad(y); return [CU + Math.cos(t) * r, y, CV + Math.sin(t) * r]; };
  for (let j = 0; j < Y.length - 1; j++) for (let i = 0; i < N; i++) { const o = b.lod ? 0 : (j % 2) / 2, q = b.lod ? 0 : ((j + 1) % 2) / 2, y0 = Y[j], y1 = Y[j + 1], A = p(i + 1 + o, y0), B = p(i + o, y0), s = q - o; // triangles alternate so every joint is a net line
    if (b.lod) { b.quad('bowl', A, B, p(i, y1), p(i + 1, y1)); continue; } const C = p(i + (s > 0 ? .5 : .5) + o, y1), D = p(i + 1.5 + o, y1); b.tri('bowl', A, B, C); b.tri('bowl', A, C, D); b.beam('net', B, C, .16, .16); b.beam('net', A, C, .16, .16); b.beam('net', A, B, .13, .13); }
  b.prism('steel', ring(24, N), 35.6, 36.5, { cap: 'roof' });
}
const RSQ = rect(-37.7, -37.3, 37.5, 36.6), RIN = rect(-34, -33.6, 33.8, 32.9);
const rth = {
  id: 'roy-thomson-hall', name: 'Roy Thomson Hall', x: RF.x, z: RF.z, y: 0, near: 700, far: 20000, footprint: RF.poly(RSQ),
  info: { built: '1982', architect: 'Arthur Erickson with Mathers & Haldenby', text: 'Home of the Toronto Symphony Orchestra. The curving canopy of diamond-shaped glass mirrors the sky by day and turns transparent at night.' },
  solids: [RF.solid(RSQ, 4, 15), ...[[15, 34.6], [21, 32], [27, 28.4], [32, 24.6]].map(([y, r]) => RF.solid(ring(r, 20), y - .5, Math.min(36.4, y + 6)))],
  build(lib, ctx) {
    const b = new Kit(lib); b.at(0, 0, 0, RF.a, 1, () => {
      drum(b); b.prism('conc', RSQ, 5, 9.4, { cap: 'pave' }); b.prism('lobby', RIN, 9.4, 12.7, { cap: false }); b.prism('conc', RSQ, 12.7, 15, { cap: 'pave', floor: 'conc' });
      for (let i = 0; i <= 9; i++) for (const [u, v] of [[-36.4 + i * 8.08, -36], [-36.4 + i * 8.08, 35.3], [-36.4, -36 + i * 7.92], [36.2, -36 + i * 7.92]]) b.cyl('conc', u, 9.3, v, .42, .42, 3.5, 10, { cap: false }); label(b, 'sign', 0, 13.2, 36.68, 15, 1.4); b.at(0, 0, 0, Math.PI, 1, () => label(b, 'sign', 0, 13.2, 37.38, 15, 1.4));
    }); nightLights(ctx, 'rth', [W(RF, 0, 12, -36, 26, 0xffd9a6, 90), W(RF, 0, 12, 36, 26, 0xffd9a6, 90), W(RF, -36, 12, 0, 26, 0xffd9a6, 90), W(RF, 36, 12, 0, 26, 0xffd9a6, 90)]);
    const g = b.build({ ...rmats(lib), sign: sign(lib, 'ROY THOMSON HALL', { font: '500 88px Helvetica, Arial, sans-serif', color: '#e8e6e0', glow: .35 }) }); return g; },
  buildFar(lib) { const b = new Kit(lib, { lod: 1 }); b.at(0, 0, 0, RF.a, 1, () => { drum(b); b.prism('conc', RSQ, 5, 15, { cap: 'pave' }); }); return b.build(rmats(lib)); },
  moves: () => [],      // update() only changes light, or adds things of its own
  update(dt, ctx, g) { const n = ctx.env.night, m = g.userData.bowl ||= (() => { let r; g.traverse(o => { if (o.material?.name === 'rth_bowl') r = o.material; }); return r; })(); if (m) m.emissiveIntensity = .02 + n * .75; },
};
const rmats = (lib) => ({ bowl: lib.mat({ name: 'rth_bowl', color: 0x74868e, metalness: .82, roughness: .1, envMapIntensity: 1.25, emissive: 0xffc47e, emissiveIntensity: .02 }), net: lib.mat({ color: 0xa9b0b2, roughness: .4, metalness: .6 }), steel: lib.mat({ color: 0x8b9294, roughness: .45, metalness: .5 }), roof: lib.mat({ pbr: 'roof_gravel', scale: 3 }), pave: lib.mat({ pbr: 'concrete', scale: 4, color: 0xa7a49d }), conc: concrete(lib, { color: 0x9c9890, pitch: 0, base: 5, up: warm }), lobby: glass(lib, { tint: 0x232c30, lit: .8, pane: [1.6, 3.4, .07] }) });

// ---------- Royal Alexandra: Beaux-Arts front on King Street, copper mansard, fly tower behind
const AF = new Frame(-56, -540, 17.5), AG = 10.3, HALL = rect(-12.4, -6, 13, 25.6), FLY = rect(-15, -24.8, 15.6, -6), FR = rect(-7.2, 25.4, 8.4, 29.9);
function alex(b) {
  b.loop(FLY, (a, c) => b.wall('brick', a, c, AG - 1, 36)); b.cap('roof', FLY, 36); b.loop(HALL, (a, c, i, L) => b.wall('brick', a, c, AG - 1, i >= 0 && a[1] > 20 && c[1] > 20 ? 21.5 : 21.5, { open: b.lod ? [] : Array.from({ length: Math.floor(L / 4.5) }, (_, j, q, n = Math.floor(L / 4.5)) => ({ u: (j + .5) / n * L, y: AG + 6.4, w: 1.2, h: 2.6, arch: 'seg', seg: 4, depth: .25 })) })); b.roof('slate', -12.4, -6, 13, 25.6, 21.5, 9, { hip: 7, eave: .3 });
  const L = 15.6, y1 = 22.4; b.loop(FR, (a, c, i, l) => { const s = a[1] > 28 && c[1] > 28; b.wall('stone', a, c, AG - 1, y1, { open: !s || b.lod ? [] : [...[2.2, 5, 7.8, 10.6, 13.4].map(u => ({ u, y: AG + .15, w: 1.9, h: 3, depth: .5, fill: 'door' })), ...[2.9, 7.8, 12.7].map(u => ({ u, y: AG + 5.2, w: 2.7, h: 4.4, arch: 'round', seg: 9, depth: .45, trim: { k: 'trim', w: .3, p: .12 } }))] }); });
  // mansard with three oval dormers
  const m = [FR[0], FR[1], FR[2], FR[3]].map(([u, v]) => [.6 + (u - .6) * .86, 27.4 + (v - 27.4) * .5]); b.prism('copper', FR, y1, 26.2, { cap: 'roof', topPoly: m }); if (b.lod) return;
  b.band('trim', FR, AG + 4.2, .5, .25); b.band('trim', FR, y1 - 2.2, .4, .2); b.band('trim', FR, y1 - .9, .9, .7); b.dentils('trim', FR, y1 - 1.2, .3, .25, .4, .5); for (const u of [-6.6, -5.6, -.9, 2.1 - .1, -1.8, 3, 6.9, 7.8]) b.column('stone', u, AG + 4.7, 30.15, .27, 5.5, { order: 'ionic', seg: 10 }); for (const u of [-4.3, .6, 5.5]) { b.box('copper', u, y1 + .1, 29.3, 2, 2.4, 1.2); b.cyl('trim', u, y1 + .1, 29.3, 1.15, .95, .3, 12); b.box('glass', u, y1 + .6, 29.93, 1.1, 1.3, .06); }
  b.box('iron', .6, AG + 3.45, 31.8, 14, .42, 3.8, 0, { bottom: true }); b.box('bulb', .6, AG + 3.36, 31.8, 13.4, .08, 3.4, 0, { bottom: true }); for (const u of [-5, .6, 6.2]) b.beam('iron', [u, AG + 3.9, 33.4], [u, AG + 6.6, 30], .07, .07); label(b, 'sign', .6, AG + 3.5, 33.76, 8, .5); label(b, 'carved', .6, y1 - 1.95, 30.02, 11, 1); b.box('trim', .6, AG - .6, 30.9, 13, .75, 1.8);
}
const amats = (lib) => ({ stone: stone(lib, { pbr: 'limestone', scale: 3, color: 0xb0a793, course: [.55, 1.3, .015, .1], up: warm }), trim: stone(lib, { pbr: 'limestone', scale: 3, color: 0xbab19e, up: warm }), brick: stone(lib, { pbr: 'brick_red', scale: 2, color: 0x8d6a56 }), slate: stone(lib, { pbr: 'roof_shingles', scale: 2, color: 0x4b4f50 }), copper: lib.mat({ color: 0x4f6f62, roughness: .7, metalness: .2 }), roof: lib.mat({ pbr: 'roof_gravel', scale: 3 }), glass: glass(lib, { tint: 0x272c2e, lit: .6, pane: [.6, .9, .06], bar: 0x3a2f25 }), door: glass(lib, { tint: 0x2a2520, lit: 1, pane: [.95, 2.4, .12], bar: 0x5a2f1c }), iron: lib.mat({ color: 0x20231f, roughness: .5, metalness: .5 }), bulb: lib.mat({ color: 0xfff0d0, emissive: 0xffd08a, emissiveIntensity: 1 }) });
const alexandra = {
  id: 'royal-alexandra', name: 'Royal Alexandra Theatre', x: AF.x, z: AF.z, y: 0, near: 420, far: 9000, footprint: AF.poly([...rect(-15, -24.8, 15.6, 25.6).slice(0, 0), [-15, -24.8], [15.6, -24.8], [15.6, -6], [13, -6], [13, 25.6], [8.4, 25.6], [8.4, 29.9], [-7.2, 29.9], [-7.2, 25.6], [-12.4, 25.6], [-12.4, -6], [-15, -6]]),
  info: { built: '1907', architect: 'John M. Lyle', text: 'The oldest continuously operating legitimate theatre in North America. Ed Mirvish bought it in 1963 and saved it from becoming a parking lot.' },
  solids: [AF.solid(HALL, 8, 26), AF.solid(FLY, 8, 36), AF.solid(FR, 8, 26)],
  build(lib, ctx) { const b = new Kit(lib); b.at(0, 0, 0, AF.a, 1, () => alex(b)); nightLights(ctx, 'royalalex', [W(AF, .6, 13, 32.5, 16, 0xffd49a, 90), W(AF, .6, 15.5, 35, 20, 0xffe0b0, 80)]); return b.build({ ...amats(lib), sign: sign(lib, 'ROYAL ALEXANDRA', { color: '#ffe9bc', glow: 1 }), carved: sign(lib, 'ROYAL ALEXANDRA THEATRE', { color: '#4a4238', glow: 0, font: '600 72px Georgia, serif' }) }); },
  buildFar(lib) { const b = new Kit(lib, { lod: 1 }); b.at(0, 0, 0, AF.a, 1, () => alex(b)); return b.build(amats(lib)); },
};

// ---------- Princess of Wales Theatre: glazed lobby front, brick hall and tall fly tower (same street frame as the Royal Alexandra)
const PG = 10.6, PH = rect(-161.7, -7, -113.7, 24.5), PF = rect(-155, -23.9, -119, -7), PL = rect(-161.7, 24.5, -113.7, 30.1), PS = rect(-161.7, -23.9, -113.7, -7);
function wales(b) {
  b.loop(PS, (a, c) => b.wall('brick', a, c, PG - 1, 24)); b.cap('roof', PS, 24); b.loop(PF, (a, c) => b.wall('brick', a, c, 23.5, 43.2)); b.cap('roof', PF, 43.2); b.loop(PH, (a, c) => b.wall('brick', a, c, PG - 1, 32.6)); b.cap('roof', PH, 32.6);
  b.loop(PL, (a, c, i, L) => { const s = a[1] > 28 && c[1] > 28; b.wall('brick', a, c, PG - 1, 30.8, { open: !s ? [] : [{ u: 24, y: PG + .1, w: 33, h: 4, depth: .6, fill: 'door', metric: true }, { u: 24, y: PG + 5.6, w: 33, h: 10.6, depth: .5, fill: 'lobby', metric: true }, ...(b.lod ? [] : [3.6, 44.4].map(u => ({ u, y: PG + 6, w: 2.4, h: 9.6, depth: .4, fill: 'lobby', metric: true })))] }); }); b.cap('roof', PL, 30.8); if (b.lod) return;
  b.band('trim', PL, PG + 16.6, .7, .3); b.band('trim', PL, 29.9, 1, .5); b.band('trim', PL, PG - .5, 1.3, .12); for (let i = 0; i <= 6; i++) b.box('trim', -154.2 + i * 5.5, PG + 5.4, 30.2, .55, 11.2, .5); b.box('iron', -137.7, PG + 4.3, 32.2, 35, .9, 4.4, 0, { bottom: true }); b.box('bulb', -137.7, PG + 4.22, 32.2, 34, .08, 3.8, 0, { bottom: true }); label(b, 'sign', -137.7, PG + 4.3, 34.45, 13, .95); label(b, 'big', -137.7, PG + 17.5, 30.2, 18, 1.6);
  for (let i = 0; i < 5; i++) b.box('trim', -161.8, PG + 1, -4 + i * 6.5, .3, 19, .8); for (const u of [-150, -128]) b.box('steel', u, 32.6, 8, 6, 2.2, 5);
}
const pmats = (lib) => ({ brick: stone(lib, { pbr: 'brick_buff', scale: 2, color: 0x9c8468, up: { ...warm, k: .2 } }), trim: stone(lib, { pbr: 'limestone', scale: 3, color: 0xada591, up: warm }), roof: lib.mat({ pbr: 'roof_gravel', scale: 3 }), steel: lib.mat({ color: 0x8b9294, roughness: .5, metalness: .4 }), lobby: glass(lib, { tint: 0x2a3438, lit: 1, pane: [1.38, 2.65, .08], glow: 1.2, blinds: 0 }), door: glass(lib, { tint: 0x2a2826, lit: 1, pane: [1.1, 3, .09], blinds: 0 }), iron: lib.mat({ color: 0x2a2320, roughness: .45, metalness: .5 }), bulb: lib.mat({ color: 0xfff0d0, emissive: 0xffd08a, emissiveIntensity: 1 }) });
const PX = AF.w([-137.7, 3]);
const princess = {
  id: 'princess-of-wales', name: 'Princess of Wales Theatre', x: PX[0], z: PX[1], y: 0, near: 420, far: 9000, footprint: AF.poly(rect(-161.8, -24, -113.7, 30.2)),
  info: { built: '1993', architect: 'Peter Smith (Lett/Smith)', text: 'Built by the Mirvish family for the musical Miss Saigon, with interior murals by Frank Stella.' },
  solids: [AF.solid(PS, 8, 24), AF.solid(PF, 20, 43.2), AF.solid(PH, 8, 32.6), AF.solid(PL, 8, 30.8)],
  build(lib, ctx) { const b = new Kit(lib); place(b, () => wales(b)); nightLights(ctx, 'pow', [W(AF, -148, 14, 33, 18, 0xffd49a, 90), W(AF, -127, 14, 33, 18, 0xffd49a, 90)]); return b.build({ ...pmats(lib), sign: sign(lib, 'PRINCESS OF WALES', { color: '#ffe9bc', glow: 1 }), big: sign(lib, 'PRINCESS OF WALES THEATRE', { color: '#3b352c', glow: 0, font: '600 70px Georgia, serif' }) }); },
  buildFar(lib) { const b = new Kit(lib, { lod: 1 }); place(b, () => wales(b)); return b.build(pmats(lib)); },
};
/** the theatre is drawn in the Royal Alexandra's street frame, so shift it back to its own origin */
function place(b, fn) { const c = Math.cos(AF.a), s = Math.sin(AF.a), u = -137.7, v = 3; b.at(-(u * c + v * s), 0, -(-u * s + v * c), AF.a, 1, fn); }
export default [rth, alexandra, princess];
