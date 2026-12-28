/* BLOCKOUT: the first pass of an area. Real positions, outlines and heights (lidar and city data), plain shapes, flat colours, no textures.
   CN Tower and Rogers Centre are shaped by hand from the measurements behind the detailed models (landmarks/cn-tower.js, rogers-centre.js); every other building is its surveyed outline pulled up to its measured height.
   Metres, y = 0 at the lake. */
import * as THREE from 'three';
import { MeshBuilder } from '../../core/meshbuilder.js';
import { edgeDist, toGrid } from '../../core/edge.js';
import { AREA } from '../../core/area.js';
import { pointInPoly } from '../../core/util.js';
import { Tile } from '../buildings/prep.js';
import { clean } from '../buildings/poly.js';
import { lift, under } from '../buildings/under.js';
import { tileSolids } from '../buildings/solids.js';
export const order = 20;

const COLOURS = { tower: 0xd8d2c6, pod: 0xf1efe9, glass: 0x5d7180, mast: 0xf1efe9, drum: 0xc9c5bc, roof: 0xf4f3ef, low: 0xb3aca1, mid: 0xa7aeb3, high: 0x8f9ca6, near: 0xc3a78c };

// ---- CN Tower: axis, leg directions, reach at grade and the pod's radii are the measured ones
const AX = -2.48, AZ = -2.48, LEG = [75.4, 195.4, 315.4].map(d => d * Math.PI / 180), FOOT = 2;
/** Y-shaped section of the shaft at height y: a hexagonal core with three legs that taper away towards the pod */
function section(y) {
  const h = Math.max(0, y - 4.4), t = Math.min(1, h / 326), q = Math.pow(Math.max(0, 1 - h / 331), 1.62), r = 8.8 - 1.1 * t, w = 4.65 - .45 * t, tip = r + 1.7 + 20.6 * q + 1.1 * Math.exp(-h / 7), tw = 2.85 + .65 * t * t, P = [];
  for (const d of LEG) { const c = Math.cos(d), s = Math.sin(d); for (const [a, b] of [[r, -w], [tip, -tw], [tip, tw], [r, w]]) P.push([AX + c * a - s * b, AZ + s * a + c * b]); } return P;
}
function tower(b) {
  const Y = [FOOT, 14, 32, 60, 100, 150, 210, 270, 334]; for (let i = 0; i + 1 < Y.length; i++) b.prism('tower', section(Y[i]), Y[i], Y[i + 1], { topPoly: section(Y[i + 1]), cap: false });
  b.lathe('pod', AX, AZ, [[7.4, 332.4], [15, 333], [20, 336.5], [21.9, 340.1], [23, 345.2]], 36); b.lathe('glass', AX, AZ, [[23, 345.2], [23.3, 353.6]], 36); b.lathe('pod', AX, AZ, [[23.3, 353.6], [22.2, 355], [18.3, 355], [16, 365.1], [0, 365.1]], 36);
  b.cyl('tower', AX, 365, AZ, 7.2, 5.4, 73, 6, { smooth: false, cap: false }); b.lathe('pod', AX, AZ, [[5.4, 437.6], [8.45, 445.4]], 24); b.lathe('glass', AX, AZ, [[8.45, 445.4], [8.5, 448]], 24); b.lathe('pod', AX, AZ, [[8.5, 448], [8.7, 449], [4, 455.5], [0, 456]], 24);
  for (const [r, y0, y1] of [[3.4, 456, 478], [3, 478, 508], [2.2, 508, 527], [1.5, 527, 540], [.8, 540, 549], [.2, 549, 554]]) b.cyl('mast', AX, y0, AZ, r, r, y1 - y0, 10);
}
// ---- Rogers Centre, in the frame of its roof: u across the arches, v along the way they slide (+v = towards the lake). Two arches and two quarter domes, as in the real roof when it is shut
const RC = { x: -171, z: 111, rot: .3122 }, lerp = (T, x) => { if (x <= T[0][0]) return T[0][1]; for (let i = 1; i < T.length; i++) if (x <= T[i][0]) { const [a, p] = T[i - 1], [c, q] = T[i]; return p + (q - p) * (x - a) / (c - a); } return T.at(-1)[1]; };
const DRUM = [[111, -100], [111, 67], [89, 66], [71, 86], [48, 101], [22, 110], [-6, 111.5], [-33, 106], [-58, 94], [-78, 76], [-87, 64], [-106, 64], [-106, -98], [-83, -99], [-62, -95], [-34, -102], [2, -104], [32, -99], [61, -95], [88, -97]], EAVES = 37.6;
const CROWN_A = [[-46, 68.5], [-30, 77.2], [-10, 82.4], [5, 84.6]], CROWN_B = [[3, 88.6], [20, 92.2], [57, 94]], DOME_N = [[40, 67.5], [60, 58], [80, 44], [88, EAVES]], DOME_S = [[56, 80.5], [75, 68.5], [95, 52], [108.5, EAVES]];
const toWorld = ([u, v]) => { const c = Math.cos(RC.rot), s = Math.sin(RC.rot); return [RC.x + c * u + s * v, RC.z - s * u + c * v]; };
/** a curved sheet f(i, j) -> [x, y, z], i and j 0..1, facing up */
function sheet(b, k, ni, nj, f) { for (let i = 0; i < ni; i++) for (let j = 0; j < nj; j++) { const p = f(i / ni, j / nj), q = f(i / ni, (j + 1) / nj), r = f((i + 1) / ni, (j + 1) / nj), s = f((i + 1) / ni, j / nj), up = (q[2] - p[2]) * (s[0] - p[0]) - (q[0] - p[0]) * (s[2] - p[2]); if (Math.abs(up) < 1e-6 && Math.hypot(r[0] - s[0], r[2] - s[2]) < 1e-6) continue; up >= 0 ? b.quad(k, p, q, r, s) : b.quad(k, p, s, r, q); } }
function stadium(b) {
  b.at(RC.x, 0, RC.z, RC.rot, 1, () => {
    b.prism('drum', DRUM, 0, EAVES);
    const arch = (v0, v1, hw, crown) => { const h = (w, v) => EAVES + (lerp(crown, v) - EAVES) * (1 - w * w); sheet(b, 'roof', 20, 2, (i, j) => { const w = i * 2 - 1, v = v0 + (v1 - v0) * j; return [w * hw, h(w, v), v]; });
      for (let i = 0; i < 20; i++) { const a = i / 10 - 1, c = (i + 1) / 10 - 1; b.quad('roof', [c * hw, EAVES, v0], [a * hw, EAVES, v0], [a * hw, h(a, v0), v0], [c * hw, h(c, v0), v0]); b.quad('roof', [a * hw, EAVES, v1], [c * hw, EAVES, v1], [c * hw, h(c, v1), v1], [a * hw, h(a, v1), v1]); } };
    arch(-46, 4, 101.5, CROWN_A); arch(3, 57.5, 103, CROWN_B);
    for (const [R, cut, side, T] of [[88, 43, -1, DOME_N], [108.5, 56, 1, DOME_S]]) sheet(b, 'roof', 20, 6, (i, j) => { const v = cut + (R - .05 - cut) * j, u = (i * 2 - 1) * Math.sqrt(Math.max(0, R * R - v * v)); return [u, lerp(T, Math.hypot(u, v)), v * side]; });
  });
}
// ---- everything else
/** the two pieces of the SkyWalk over Lower Simcoe Street, which the source data stands on the road: points below them, world metres */
const BRIDGES = [[188, -168], [218, -68]], ROOM = 5.2;
const NEAR = [[-85, 225, -180, -84], [5, 115, -20, 70], [-75, 130, 140, 265]];        // Convention Centre, Aquarium, Roundhouse: on the street grid u0, u1, v0, v1
/** The outlines go through the same preparation as in the detailed area (modules/buildings): footbridges are lifted, and where a street runs through below a building its wall stays open there. What is drawn is exactly what you bump into. */
async function others(ctx, b, solids, walls) {
  const drum = DRUM.map(p => toWorld([p[0] * 1.03, p[1] * 1.03])), T = AREA.tiles, streets = new Map(), street = (x, z) => { const k = x + '_' + z; if (!streets.has(k)) streets.set(k, ctx.loadPack(`data/traffic/${k}.bin`).catch(() => null)); return streets.get(k); }, jobs = []; let n = 0;
  for (let tx = T.tx0; tx <= T.tx1; tx++) for (let tz = T.tz0; tz <= T.tz1; tz++) jobs.push(Promise.all([ctx.loadPack(`data/buildings/${tx}_${tz}.bin`), ctx.terrain.load(tx, tz)]).then(([d]) => d && new Tile(d, tx, tz, [], ctx.heightAt)));
  for (const t of await Promise.all(jobs)) {
    if (!t) continue; const { d } = t, ox = t.ox, oz = t.oz, world = (p) => p.map(q => [q[0] + ox, q[1] + oz]);
    for (let i = 0; i < t.n; i++) { const x = t.cx[i] + ox, z = t.cz[i] + oz; if (edgeDist(x, z) < -25 || Math.hypot(x - AX, z - AZ) < 34 || pointInPoly(x, z, drum)) t.skip[i] = 1; }
    for (const [X, Z] of BRIDGES) for (let i = 0; i < t.n; i++) { if (t.skip[i] || d.min[i] || d.h[i] > 25 / .05 || !pointInPoly(X - ox, Z - oz, t.ring(i))) continue; d.min[i] = Math.round((ctx.heightAt(X, Z) + ROOM) / .05) - d.base[i]; }
    lift(t); await under(t, street); const skip = t.skip, one = new Uint8Array(t.n).fill(1); t.skip = one;
    for (let i = 0; i < t.n; i++) {
      if (skip[i]) continue; one[i] = 0; const w = tileSolids(t); one[i] = 1; if (!w.y0.length) continue; n++;
      const [u, v] = toGrid(t.cx[i] + ox, t.cz[i] + oz), h = (d.h[i] + d.rh[i] * .6) * .05, top = d.base[i] * .05 + h, k = NEAR.some(q => u > q[0] && u < q[1] && v > q[2] && v < q[3]) && h < 50 ? 'near' : h < 25 ? 'low' : h < 75 ? 'mid' : 'high';
      const yards = []; for (let r = d.ring0[i] + 1; r < d.ring0[i + 1]; r++) { const q = clean(t.raw(i, r)); if (q.length > 2) yards.push(world(q)); }
      for (let j = 0; j < w.y0.length; j++) {
        const poly = []; for (let q = w.start[j]; q < w.start[j + 1]; q++) poly.push([w.xz[q * 2] + ox, w.xz[q * 2 + 1] + oz]); const body = j === 0, y0 = w.y0[j], y1 = body ? top : w.y1[j], holes = body ? yards : [], s = { poly, y0, y1 };
        b.prism(k, poly, y0, y1, { holes, floor: body && (d.min[i] > 0 || !!w.un[j] || d.style[i] === 22) });
        for (const q of holes) { const R = MeshBuilder.ccw(q); for (let e = 0; e < R.length; e++) { const A = R[e], B = R[(e + 1) % R.length]; b.quad(k, [A[0], y0, A[1]], [B[0], y0, B[1]], [B[0], y1, B[1]], [A[0], y1, A[1]]); } }
        if (body && !(d.min[i] > 0) && !w.un[j] && d.style[i] !== 22) screen(walls, poly, y1);
        if (w.un[j]) { s.under = []; for (let q = (w.un[j] >> 6) - 1, e = q + (w.un[j] & 63); q < e; q++) { const g = w.seg.subarray(q * 5, q * 5 + 5); s.under.push([g[0] + ox, g[1] + oz, g[2] + ox, g[3] + oz, g[4]]); } }
        if (!holes.length) solids.push(s); else for (const q of [poly, ...holes]) for (let e = 0; e < q.length; e++) { const A = q[e], B = q[(e + 1) % q.length], l = Math.hypot(B[0] - A[0], B[1] - A[1]); if (l < .1) continue; const nx = (B[1] - A[1]) / l * .15, nz = -(B[0] - A[0]) / l * .15; solids.push({ poly: [[A[0] + nx, A[1] + nz], [B[0] + nx, B[1] + nz], [B[0] - nx, B[1] - nz], [A[0] - nx, A[1] - nz]], y0, y1, under: s.under }); }
      }
    }
  }
  return n;
}
/** walls that hide what is behind them, for the culling module: x0, z0, x1, z1, top; outward side on the left-hand normal */
function screen(out, poly, top) { let area = 0; const n = poly.length; for (let i = 0, j = n - 1; i < n; j = i++) area += poly[j][0] * poly[i][1] - poly[i][0] * poly[j][1]; for (let i = 0, j = n - 1; i < n; j = i++) { const a = poly[area > 0 ? j : i], b = poly[area > 0 ? i : j]; if (Math.abs(b[0] - a[0]) + Math.abs(b[1] - a[1]) >= 1.2) out.push(a[0], a[1], b[0], b[1], top); } }
export default async function create(ctx) {
  const b = new MeshBuilder(), solids = [{ poly: section(6), y0: -5, y1: 334 }, { poly: DRUM.map(toWorld), y0: -5, y1: EAVES }], walls = []; tower(b); stadium(b); screen(walls, DRUM.map(toWorld), EAVES); const n = await others(ctx, b, solids, walls);
  const mats = {}; for (const k in COLOURS) mats[k] = ctx.materials.register(new THREE.MeshStandardMaterial({ color: COLOURS[k], roughness: k === 'glass' ? .35 : .85, side: k === 'roof' ? THREE.DoubleSide : THREE.FrontSide }));
  const g = b.build(mats); g.name = 'blockout'; for (const m of g.children) { m.matrixAutoUpdate = false; } ctx.scene.add(g); g.updateMatrixWorld(true); ctx.collision.addSolids('blockout', solids);
  const occ = [{ key: 'blockout', occ: new Float32Array(walls) }]; ctx.services.provide('blockout', { occluders: () => occ });
  ctx.services.provide('landmarks', { list: [{ id: 'cn-tower', name: 'CN Tower', x: AX, z: AZ, info: { kind: 'Tower', built: '1976', height: 553.3 } }, { id: 'rogers-centre', name: 'Rogers Centre', x: RC.x, z: RC.z, info: { kind: 'Stadium', built: '1989', height: 86 } }] });
  return { stats: { buildings: n + 2, solids: solids.length } };
}
