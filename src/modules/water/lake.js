import * as THREE from 'three';
import { EDGE, edgeDist } from '../../core/edge.js';
/** CDLOD quadtree over the whole lake: one instanced grid patch, squares without lake skipped, frustum culled on the CPU. One draw call. */
const LEAF = 8, LEVELS = 15, MAX = 420;
export class Lake {
  constructor(D, material, low) {
    this.D = D; const n = this.grid = low ? 12 : 20, v = [], idx = []; for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) v.push(i, 0, j);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i, b = a + 1, c = a + n + 1, d = c + 1; (i + j) & 1 ? idx.push(a, c, b, b, c, d) : idx.push(a, c, d, a, d, b); }
    const g = this.geo = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setIndex(idx);
    this.node = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4).setUsage(THREE.DynamicDrawUsage); this.range = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 2), 2).setUsage(THREE.DynamicDrawUsage); g.setAttribute('aNode', this.node); g.setAttribute('aRange', this.range);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9); const m = this.mesh = new THREE.Mesh(g, material); m.name = 'lake'; m.frustumCulled = false; m.renderOrder = 900; m.castShadow = m.receiveShadow = false; m.matrixAutoUpdate = false; m.userData.noAO = true;
    this.fr = new THREE.Frustum(); this.pm = new THREE.Matrix4(); this.box = new THREE.Box3(); this.k = low ? 1.9 : 2.6; this.R = Array.from({ length: LEVELS }, (_, l) => LEAF * 2 ** l * this.k);
  }
  update(cam, k = 1) {      // k < 1: coarser grid, for views from inland streets
    for (let l = 0; l < LEVELS; l++) this.R[l] = LEAF * 2 ** l * this.k * k;
    this.pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); this.fr.setFromProjectionMatrix(this.pm); this.fr.planes[4].constant = 1e9;   // no far plane
    this.fr.planes[5].constant += 1e9; this.x = cam.position.x; this.y = Math.max(0.1, Math.abs(cam.position.y)); this.z = cam.position.z; this.n = 0; this.near = 1e9; const S = LEAF * 2 ** (LEVELS - 1), i0 = Math.floor(this.x / S), j0 = Math.floor(this.z / S);
    for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) this.sel((i0 + i) * S, (j0 + j) * S, S, LEVELS - 1);
    this.geo.instanceCount = this.n; this.node.clearUpdateRanges(); this.node.addUpdateRange(0, this.n * 4); this.range.clearUpdateRanges(); this.range.addUpdateRange(0, this.n * 2); this.node.needsUpdate = this.range.needsUpdate = true; this.mesh.visible = this.n > 0;
  }
  sel(x, z, s, l) {
    if (x > EDGE.x1 || z > EDGE.z1 || x + s < EDGE.x0 || z + s < EDGE.z0 || edgeDist(x + s / 2, z + s / 2) < -s * .71) return;       // beyond the edge the sky module draws mist
    const dx = Math.max(x - this.x, 0, this.x - x - s), dz = Math.max(z - this.z, 0, this.z - z - s), d = Math.sqrt(dx * dx + dz * dz + this.y * this.y);
    this.box.min.set(x, -1, z); this.box.max.set(x + s, 1, z + s); if (!this.fr.intersectsBox(this.box)) return; if (!this.D.levels.any(x, z, s)) return;
    if (l > 0 && d < this.R[l - 1]) { const h = s / 2; this.sel(x, z, h, l - 1); this.sel(x + h, z, h, l - 1); this.sel(x, z + h, h, l - 1); this.sel(x + h, z + h, h, l - 1); return; }
    if (this.n >= MAX) return; const f = Math.sqrt(dx * dx + dz * dz); if (f < this.near) this.near = f; const a = this.node.array, b = this.range.array, i = this.n++; a[i * 4] = x; a[i * 4 + 1] = z; a[i * 4 + 2] = s; a[i * 4 + 3] = l; const e = l === LEVELS - 1 ? 1e9 : this.R[l]; b[i * 2] = e * .72; b[i * 2 + 1] = e * .98;
  }
}
