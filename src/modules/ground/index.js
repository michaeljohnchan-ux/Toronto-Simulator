import * as THREE from 'three';
import { TILE } from '../../core/util.js';
// STUB (replaced by the ground agent): plain terrain grid.
export const order = 10;
export default async function create(ctx) {
  const mat = ctx.materials.register(new THREE.MeshStandardMaterial({ color: 0x7d8471, roughness: 1 }));
  const load = (seg) => async (tx, tz) => { await ctx.terrain.load(tx, tz); const n = seg + 1, g = new THREE.PlaneGeometry(TILE, TILE, seg, seg); g.rotateX(-Math.PI / 2); g.translate(TILE / 2, 0, TILE / 2); const p = g.attributes.position; for (let i = 0; i < n * n; i++) p.setY(i, ctx.heightAt(tx * TILE + p.getX(i), tz * TILE + p.getZ(i))); g.computeVertexNormals(); const m = new THREE.Mesh(g, mat); m.position.set(tx * TILE, 0, tz * TILE); m.receiveShadow = true; ctx.scene.add(m); return m; };
  ctx.tiles.layer({ name: 'ground', lods: [{ radius: 1500, load: load(128) }, { radius: 12000, load: load(16) }], unload: (m) => { ctx.scene.remove(m); m.geometry.dispose(); } });
  return {};
}
