/* CULLING. In the streets a few facades hide almost the whole city. This works out what they hide, on the CPU, without any GPU read-back:
     1. the walls of the nearby buildings go into a horizon around the camera: for 512 directions and 28 distances, how high up nothing can be seen any more
     2. every fixed mesh (128 m of buildings, 64 m of furniture, landmarks, shop fronts, trees ...) is compared with it by its bounding box
   Hidden meshes leave layer 0 (the main camera) for layer 1, where the shadow pass still finds them. It is conservative: the horizon is shrunk by how far the camera may move until the next one.
   ctx.services.get('culling'): hidden(x, yTop, z, r) -> true when something that size cannot be seen (cars, people);  inView(x, y, z, r) frustum test of this frame;  stats.   ?occ=0 switches it off */
import * as THREE from 'three';
import { all as rangeMeshes } from '../../core/ranges.js'; import { edgeDist } from '../../core/edge.js';
export const order = 92;
const TILE = 1024, NB = 512, NR = 28, D0 = 5, Q = Math.log(1.22), STEP = Math.PI * 2 / NB, RMAX = 900, ROOTS = new Set(['buildings', 'furniture', 'landmarks', 'storefronts', 'structures', 'vegetation', 'ground', 'inland-water', 'blockout']);
export default async function create(ctx) {
  const { scene, camera } = ctx, on = ctx.params.get('occ') !== '0', cx = new Float32Array(NB), sx = new Float32Array(NB), H = new Float32Array(NB * NR), C = new Float32Array(NB * NR), near = new Float32Array(NB), win = new Uint16Array(NB), eye = new THREE.Vector3(1e9, 0, 0), last = new THREE.Vector3(1e9, 0, 0), box = new THREE.Box3(), frustum = new THREE.Frustum(), pm = new THREE.Matrix4(), sph = new THREE.Sphere(), rec = new WeakMap(); let live = [], valid = false, f = 0, speed = 0, delta = 1, seenKey = '', stats = { walls: 0, tested: 0, hidden: 0, ms: 0 };
  for (let i = 0; i < NB; i++) { cx[i] = Math.cos((i + 0.5) * STEP); sx[i] = Math.sin((i + 0.5) * STEP); }

  // ---- walls of one building tile: x0,z0,x1,z1,top; outward side on the left-hand normal
  function wallsOf(t) {
    if (t.occ) return t.occ; const q = t.q, ox = t.tx * TILE - 256, oz = t.tz * TILE - 256, out = []; for (let i = 0; i < q.n; i++) {
      if (q.skip[i] || q.min[i] || q.open?.[i] || q.style[i] === 22) continue; const h = q.h[i] * 0.05; if (h < 3) continue; const r = q.ring0[i], a = q.vert0[r], b = q.vert0[r + 1], top = q.base[i] * 0.05 + h; let area = 0; for (let k = a, j = b - 1; k < b; j = k++) area += q.xz[j * 2] * q.xz[k * 2 + 1] - q.xz[k * 2] * q.xz[j * 2 + 1];
      for (let k = a, j = b - 1; k < b; j = k++) { const s = area > 0 ? j : k, e = area > 0 ? k : j, x0 = q.xz[s * 2] / 40 + ox, z0 = q.xz[s * 2 + 1] / 40 + oz, x1 = q.xz[e * 2] / 40 + ox, z1 = q.xz[e * 2 + 1] / 40 + oz; if (Math.abs(x1 - x0) + Math.abs(z1 - z0) < 1.2) continue; out.push(x0, z0, x1, z1, top); } }
    return t.occ = new Float32Array(out);
  }
  function horizon(tiles) {
    H.fill(-1e3); near.fill(1e9); const ex = eye.x, ey = eye.y + 0.4, ez = eye.z; let n = 0;
    for (const t of tiles) { const W = wallsOf(t); for (let i = 0; i < W.length; i += 5) { const T = W[i + 4] - ey; if (T < 1) continue; const ax = W[i] - ex, az = W[i + 1] - ez, bx = W[i + 2] - ex, bz = W[i + 3] - ez, c = ax * bz - az * bx; if (c >= -0.01) continue; /* seen from behind */ const da = ax * ax + az * az, db = bx * bx + bz * bz; if (da > RMAX * RMAX && db > RMAX * RMAX) continue;
        // a -> b runs clockwise as c < 0: bins from b to a
        let a0 = Math.atan2(bz, bx) / STEP, a1 = Math.atan2(az, ax) / STEP; if (a1 < a0) a1 += NB; const i0 = Math.ceil(a0 - 0.5), i1 = Math.floor(a1 - 0.5); if (i1 < i0) continue; n++; const dx = bx - ax, dz = bz - az;
        for (let j = i0; j <= i1; j++) { const b = j & (NB - 1), d = c / (cx[b] * dz - sx[b] * dx); if (!(d > 0) || d > 1e4) continue; const k = d <= D0 ? 0 : Math.ceil(Math.log(d / D0) / Q); if (k >= NR) continue; const v = T / (d + delta), o = k * NB + b; if (v > H[o]) H[o] = v; if (d < near[b]) near[b] = d; } } }
    // everything nearer than ring k, then shrunk sideways by the way the camera may go
    for (let k = 1; k < NR; k++) for (let b = 0, o = k * NB; b < NB; b++, o++) if (H[o - NB] > H[o]) H[o] = H[o - NB];
    for (let b = 0; b < NB; b++) win[b] = near[b] > 1e8 ? 0 : Math.min(NB >> 2, 1 + Math.ceil(Math.atan(delta / Math.max(near[b], 0.5)) / STEP));
    for (let k = 0; k < NR; k++) { const o = k * NB; for (let b = 0; b < NB; b++) { let v = H[o + b]; if (v > 0) for (let w = win[b], j = 1; j <= w && v > 0; j++) { const p = H[o + ((b + j) & (NB - 1))], q = H[o + ((b - j) & (NB - 1))]; if (p < v) v = p; if (q < v) v = q; } C[o + b] = v; } } stats.walls = n;
  }
  const covered = (a0, a1, D, tan) => { const k = Math.floor(Math.log(D / D0) / Q); if (k < 0) return false; const o = Math.min(k, NR - 1) * NB, i0 = Math.floor(a0 / STEP), i1 = Math.floor(a1 / STEP); for (let i = i0; i <= i1; i++) if (C[o + (i & (NB - 1))] < tan) return false; return true; };
  /** wholly past the edge of the map, where the mist hides everything */
  const beyond = (b) => { const x = (b.min.x + b.max.x) / 2, z = (b.min.z + b.max.z) / 2; return edgeDist(x, z) < -Math.hypot(b.max.x - x, b.max.z - z) - 5; };
  function boxHidden(b, back = 0) {      // back: m by which it may stand inside the outline of its own building
    const x0 = b.min.x - eye.x, x1 = b.max.x - eye.x, z0 = b.min.z - eye.z, z1 = b.max.z - eye.z, dx = Math.max(x0, 0, -x1), dz = Math.max(z0, 0, -z1), D = Math.hypot(dx, dz) - delta - back; if (D < D0) return false;
    const mid = Math.atan2(z0 + z1, x0 + x1), cm = Math.cos(mid), sm = Math.sin(mid); let lo = 0, hi = 0; for (let i = 0; i < 4; i++) { const x = i & 1 ? x1 : x0, z = i & 2 ? z1 : z0, a = Math.atan2(cm * z - sm * x, cm * x + sm * z); if (a < lo) lo = a; if (a > hi) hi = a; }
    return covered(mid + lo, mid + hi, D, Math.max(0.001, (b.max.y + 0.3 - eye.y) / D));
  }

  // ---- fixed meshes
  const set = (o, hide) => { const L = o.layers; if (hide) L.mask = L.mask & ~1 | 2; else L.mask = L.mask & ~2 | 1; };
  const shown = (o) => { for (; o; o = o.parent) { if (!o.visible) return false; if (o === scene) return true; } return false; };
  function gather() {      // whatever has been switched off or taken out must not come back hidden
    for (const o of live) if (!shown(o)) set(o, false); live.length = 0; let slack = 0; const walk = (o) => { if (!o.visible) return; if ((o.isMesh || o.isPoints || o.isLine) && o.frustumCulled && !o.rangeMesh && !o.isBatchedMesh && !o.isSkinnedMesh) { live.push(o); o.userData.slack = slack; } const c = o.children; for (let i = 0; i < c.length; i++) walk(c[i]); };
    for (const r of scene.children) if (ROOTS.has(r.name)) { slack = r.name === 'storefronts' ? 7 : 0; walk(r); }
  }
  function bounds(o) {      // null: moves about or has no bounds, leave it alone
    const e = o.matrixWorld.elements, g = o.geometry, n = o.isInstancedMesh ? o.count : -1; const S0 = g.isInstancedBufferGeometry ? g.boundingSphere : null, sk = S0 ? S0.center.x + S0.center.z * 3 + S0.radius : 0; if (g.isInstancedBufferGeometry && !S0) return null; let r = rec.get(o); if (r && r.g === g && r.n === n && r.sk === sk) { if (r.box && (r.x !== e[12] || r.y !== e[13] || r.z !== e[14] || r.c !== e[0])) r.box = null; return r.box; }
    if (!r) o.updateWorldMatrix(true, false);      // just added: not placed yet
    r = { g, n, sk, x: e[12], y: e[13], z: e[14], c: e[0], box: null }; rec.set(o, r); let s = null; if (o.isInstancedMesh) { if (!o.boundingSphere) o.computeBoundingSphere(); s = o.boundingSphere; } else if (o.boundingSphere) { s = o.boundingSphere; } else if (!S0) { if (!g.boundingBox && g.attributes.position?.array && !g.attributes.position.isInterleavedBufferAttribute) g.computeBoundingBox(); if (!g.boundingSphere) g.computeBoundingSphere(); }
    const b = new THREE.Box3(); if (s) { if (s.radius < 0) return null; s = sph.copy(s).applyMatrix4(o.matrixWorld); b.min.copy(s.center).addScalar(-s.radius); b.max.copy(s.center).addScalar(s.radius); }
    else { if (S0) { s = sph.copy(S0).applyMatrix4(o.matrixWorld); b.min.copy(s.center).addScalar(-s.radius); b.max.copy(s.center).addScalar(s.radius); r.box = b; return b; } if (g.boundingBox) b.copy(g.boundingBox).applyMatrix4(o.matrixWorld); if (g.boundingSphere) { s = sph.copy(g.boundingSphere).applyMatrix4(o.matrixWorld); box.min.copy(s.center).addScalar(-s.radius); box.max.copy(s.center).addScalar(s.radius); g.boundingBox ? b.intersect(box) : b.copy(box); } }
    r.box = Number.isFinite(b.min.x + b.max.x + b.max.y) ? b : null; return r.box;
  }
  function sweep() { let h = 0; for (const o of live) { const b = bounds(o), hide = !!b && !api.off && (beyond(b) || valid && boxHidden(b, o.userData.slack)); if (hide) h++; if (hide === !!(o.layers.mask & 1)) set(o, hide); } let n = live.length; for (const m of rangeMeshes) for (const r of m.ranges) { n++; r.hidden = !api.off && (beyond(r.box) || valid && boxHidden(r.box)); if (r.hidden) h++; } stats.tested = n; stats.hidden = h; }

  const api = {
    stats, /** for tools/test-culling.mjs: hide nothing */ off: false, get valid() { return valid; },
    hidden(x, y, z, r) { if (!valid || api.off) return false; const dx = x - eye.x, dz = z - eye.z, d = Math.hypot(dx, dz), D = d - r - delta; if (D < D0) return false; const a = Math.atan2(dz, dx), w = Math.asin(Math.min(1, r / d)); return covered(a - w, a + w, D, Math.max(0.001, (y - eye.y) / D)); },
    inView(x, y, z, r) { sph.center.set(x, y, z); sph.radius = r; return frustum.intersectsSphere(sph); },
    /** call after moving things about at once */ refresh() { eye.set(1e9, 0, 0); },
    /** the frustum of the camera as it is now */ frame() { camera.updateMatrixWorld(); frustum.setFromProjectionMatrix(pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)); },
  };
  ctx.services.provide('culling', api); ctx.events.on('teleport', () => { api.refresh(); });
  return {
    api, update(dt) {
      try { work(dt); } finally { const px = 2 * Math.tan(camera.fov * Math.PI / 360); for (const m of rangeMeshes) m.prepare(frustum, camera.position, px); }
    },
  };
  function work(dt) {
      f++; const p = camera.position; api.frame(); const v = dt > 0 ? last.distanceTo(p) / dt : 0; last.copy(p); speed += (Math.min(v, 200) - speed) * 0.2; if (!on) return;
      const B = ctx.services.get('buildings') || ctx.services.get('blockout'), tiles = B?.occluders?.(); const dist = eye.distanceTo(p), key = tiles ? tiles.length === 1 ? tiles[0].key : tiles.map(t => t.key).join() : '', moved = dist > delta * 0.55, fresh = key !== seenKey; if (!moved && !fresh && f % 12) return;
      const t0 = performance.now(); if (moved || fresh || !valid) { eye.copy(p); seenKey = key; delta = Math.min(6, 0.9 + speed * 0.12); valid = !!tiles?.length && p.y - ctx.heightAt(p.x, p.z) < 160; if (valid) horizon(tiles); } if (fresh || f % 12 === 0 || !live.length) gather(); sweep(); stats.ms = performance.now() - t0;
  }
}
