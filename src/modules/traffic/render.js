// Instanced drawing of all vehicles. Two populations share the geometry: moving (rewritten every frame) and parked (rewritten when the camera has moved).
import * as THREE from 'three';
import { TYPES } from './types.js';
import { buildVehicle } from './shape.js';
import { vehicleMaterial } from './material.js';
export const LOD = [13, 60, 190], ALIAS = { taxi2: 'taxi' };
const lin = (h) => { const c = LIN.get(h); if (c) return c; const k = new THREE.Color(h); LIN.set(h, k); return k; }, LIN = new Map();
const geoCache = new Map(); export function vehicleGeometry(type, det) { const k = type + det; if (!geoCache.has(k)) geoCache.set(k, buildVehicle(type, TYPES[type], det)); return geoCache.get(k); }
let mats = null; export const vehicleMaterials = (ctx) => mats ||= { close: vehicleMaterial(ctx, { close: true }), glass: vehicleMaterial(ctx, { glass: true }), mid: vehicleMaterial(ctx), far: vehicleMaterial(ctx, { far: true }) };

/** instanced copies of one geometry; grows on demand */
export class Batch {
  constructor(parent, geo, mat, { shadow = true, dynamic = true, glass = null, glassMat = null } = {}) { Object.assign(this, { parent, geo, mat, shadow, dynamic, glassGeo: glass, glassMat }); this.n = 0; this.cap = 0; this.mesh = null; this.gm = null; }
  grow(n) {
    const cap = Math.max(8, Math.ceil(n * 1.5)), M = new Float32Array(cap * 16), C = new Float32Array(cap * 3), S = new Float32Array(cap * 4); if (this.M) { M.set(this.M); C.set(this.C); S.set(this.S); } this.M = M; this.C = C; this.S = S; this.cap = cap; const u = this.dynamic ? THREE.DynamicDrawUsage : THREE.StaticDrawUsage, a = this.aM = new THREE.InstancedBufferAttribute(M, 16), b = this.aC = new THREE.InstancedBufferAttribute(C, 3), c = this.aS = new THREE.InstancedBufferAttribute(S, 4); for (const q of [a, b, c]) q.setUsage(u);
    const mk = (g0, mat, old, shadow) => { if (old) { this.parent.remove(old); old.geometry.dispose(); } const g = new THREE.BufferGeometry(); for (const k in g0.attributes) g.setAttribute(k, g0.attributes[k]); g.setIndex(g0.index); g.boundingSphere = g0.boundingSphere; g.setAttribute('iCol', b); g.setAttribute('iSt', c); const m = new THREE.InstancedMesh(g, mat, 0); m.instanceMatrix = a; m.frustumCulled = false; m.castShadow = shadow; m.receiveShadow = true; m.name = 'vehicles'; this.parent.add(m); return m; };
    this.mesh = mk(this.geo, this.mat, this.mesh, this.shadow); if (this.glassGeo) { this.gm = mk(this.glassGeo, this.glassMat, this.gm, false); this.gm.renderOrder = 2; }
  }
  push(x, y, z, yaw, pitch, roll, col, mask, spin, steer, code) {
    const i = this.n++; if (i >= this.cap) this.grow(i + 1); const M = this.M, o = i * 16, cy = Math.cos(yaw), sy = -Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch), cr = Math.cos(roll), sr = Math.sin(roll);      // R = Ry(-yaw) Rx(pitch) Rz(roll)
    M[o] = cy * cr + sy * sp * sr; M[o + 1] = cp * sr; M[o + 2] = -sy * cr + cy * sp * sr; M[o + 3] = 0; M[o + 4] = -cy * sr + sy * sp * cr; M[o + 5] = cp * cr; M[o + 6] = sy * sr + cy * sp * cr; M[o + 7] = 0; M[o + 8] = sy * cp; M[o + 9] = -sp; M[o + 10] = cy * cp; M[o + 11] = 0; M[o + 12] = x; M[o + 13] = y; M[o + 14] = z; M[o + 15] = 1;
    const c = lin(col), k = i * 3, s = i * 4; this.C[k] = c.r; this.C[k + 1] = c.g; this.C[k + 2] = c.b; this.S[s] = mask; this.S[s + 1] = spin; this.S[s + 2] = steer; this.S[s + 3] = code;
  }
  end() { if (!this.mesh) return; for (const m of [this.mesh, this.gm]) if (m) { m.count = this.n; m.visible = this.n > 0; } if (this.n) for (const [a, k] of [[this.aM, 16], [this.aC, 3], [this.aS, 4]]) { a.clearUpdateRanges(); a.addUpdateRange(0, this.n * k); a.needsUpdate = true; } }
}
export class Fleet {
  constructor(ctx, root, dynamic) { this.ctx = ctx; this.root = root; this.dynamic = dynamic; this.b = new Map(); this.pending = 0; }
  begin() { for (const b of this.b.values()) b.n = 0; this.built = 0; }
  batch(type, lod) {
    type = ALIAS[type] || type; const k = type + lod; let b = this.b.get(k); if (b) return b; if (!geoCache.has(type + (2 - lod)) && this.built++ > 0 && lod < 3) { this.pending++; return lod < 3 ? this.batch(type, lod + 1) : null; }      // at most one new body per frame
    const g = vehicleGeometry(type, 2 - lod), M = vehicleMaterials(this.ctx); b = new Batch(this.root, g.body, lod === 0 ? M.close : lod === 1 ? M.mid : M.far, { shadow: lod < 3, dynamic: this.dynamic, glass: g.glass, glassMat: M.glass }); this.b.set(k, b); return b;
  }
  end() { for (const b of this.b.values()) b.end(); }
}
/** soft contact shadow under every vehicle */
export class Blobs {
  constructor(ctx, root) { const m = this.mat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }); m.name = 'vehicle-contact'; m.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vB;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvB=position.xz;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vB;').replace('#include <map_fragment>', 'vec2 d=smoothstep(vec2(.5),vec2(.30,.40),abs(vB)); diffuseColor.a=d.x*d.y*.72;'); }; ctx.materials.register(m, { lights: false, shadows: false, wet: false, snow: false }); this.root = root; this.g = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2); this.cap = 0; this.n = 0; }
  begin() { this.n = 0; } push(x, y, z, yaw, w, l, pitch, roll = 0) { const i = this.n++; if (i >= this.cap) { const cap = Math.max(64, i * 2), A = new Float32Array(cap * 16); if (this.A) A.set(this.A); this.A = A; this.cap = cap; if (this.mesh) { this.root.remove(this.mesh); this.mesh.dispose(); } this.mesh = new THREE.InstancedMesh(this.g, this.mat, 0); this.mesh.instanceMatrix = new THREE.InstancedBufferAttribute(A, 16).setUsage(THREE.DynamicDrawUsage); this.mesh.frustumCulled = false; this.mesh.renderOrder = 1; this.root.add(this.mesh); }
    const o = i * 16, A = this.A, c = Math.cos(yaw), s = -Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch); w *= 1.45; l *= 1.18; A[o] = c * w; A[o + 1] = Math.sin(roll) * w; A[o + 2] = -s * w; A[o + 3] = 0; A[o + 4] = 0; A[o + 5] = 1; A[o + 6] = 0; A[o + 7] = 0; A[o + 8] = s * cp * l; A[o + 9] = -sp * l; A[o + 10] = c * cp * l; A[o + 11] = 0; A[o + 12] = x; A[o + 13] = y + 0.025; A[o + 14] = z; A[o + 15] = 1; }
  end() { if (!this.mesh) return; this.mesh.count = this.n; const a = this.mesh.instanceMatrix; a.clearUpdateRanges(); a.addUpdateRange(0, this.n * 16); a.needsUpdate = true; }
}
