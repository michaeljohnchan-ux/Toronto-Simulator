/* CN TOWER, the outside, as it stands. One file per part, all on the measurements in measure.js:
     shaft.js   the concrete legs and the glazed lift shafts        pod.js    main pod, 332-365 m            upper.js  upper shaft, SkyPod, antenna
     base.js    entrance building and the ground around the feet    lights.js the night lighting             materials.js  concrete, shared by shaft, upper and base
   Every part exports build(kit) -> { near?, far?, always?: Object3D, update?(dt, ctx, dist) }. always: drawn from everywhere; near: small things, drawn only within kit.NEAR metres of the part (or the part's own exported NEAR); far: instead of near.
   Metres, local to the tower's axis (measure.js). */
import * as THREE from 'three';
import { MeshBuilder } from '../../core/meshbuilder.js';
import * as M from './measure.js';
import { materials } from './materials.js';
import * as shaft from './shaft.js';
import * as pod from './pod.js';
import * as upper from './upper.js';
import * as base from './base.js';
import * as lights from './lights.js';
export const order = 21;
const PARTS = { shaft, pod, upper, base, lights };
export default async function create(ctx) {
  const root = new THREE.Group(); root.name = 'cntower'; root.position.set(M.AXIS[0], 0, M.AXIS[1]);
  const kit = { ctx, THREE, M, MeshBuilder, root, led: lights.led(ctx), NEAR: 420 }, list = []; kit.mats = await materials(kit);
  for (const n in PARTS) { try { const p = await PARTS[n].build(kit); if (!p) continue; for (const k of ['always', 'near', 'far']) if (p[k]) { p[k].name ||= `cntower-${n}-${k}`; root.add(p[k]); } list.push({ n, y: PARTS[n].Y ?? 0, reach: PARTS[n].NEAR ?? kit.NEAR, ...p }); } catch (e) { console.error(`cntower ${n}:`, e); } }
  root.traverse(o => { o.updateMatrix(); o.matrixAutoUpdate = !!o.userData.moves; }); ctx.scene.add(root); root.updateMatrixWorld(true);
  return { root, parts: list, update(dt) { const c = ctx.camera.position; kit.led.update?.(dt); for (const p of list) { const d = Math.hypot(c.x - M.AXIS[0], c.y - (p.n === 'shaft' ? Math.min(Math.max(c.y, 10), 330) : p.y), c.z - M.AXIS[1]), z = d * Math.tan(ctx.camera.fov * Math.PI / 360) / .577, near = z < p.reach * (p.isNear ? 1.05 : 1); if (near !== p.isNear) { p.isNear = near; if (p.near) p.near.visible = near; if (p.far) p.far.visible = !near; } p.update?.(dt, ctx, d); } } };
}
