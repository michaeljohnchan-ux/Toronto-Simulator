import * as THREE from 'three';
import { MeshBuilder } from '../../core/meshbuilder.js';
import { createFacade } from '../../materials/facade.js';
import { LANDMARKS } from '../../core/landmarks.js';
import { createMerger } from './merge.js';
import { paving } from './floors.js';
import { feet } from './feet.js';
/** Landmark manager. Each src/landmarks/<slug>.js default-exports ONE landmark or an array of them:
 *  { id, name, x, z | lon, lat, footprint:[[x,z]..] (world metres; hides generic buildings), hide:{building:[polys],tree:[polys],furniture:[polys],sign:[polys],ground:[polys]},
 *    y? (default terrain height at x,z), near: 1200 (m, detailed model range), far: 30000, build(lib,ctx)->Object3D in local metres relative to (x,y,z),
 *    buildFar?(lib,ctx) (cheap silhouette; default: detailed one is kept), update?(dt,ctx,obj), info:{built,architect,height,text}, solids?:[{poly,y0,y1}] world, floors?:[...] } */
export const order = 40;
export { LANDMARKS };
export default async function create(ctx) {
  const group = new THREE.Group(); group.name = 'landmarks'; ctx.scene.add(group); const mats = new Map(), merge = createMerger(ctx, group);
  const lib = { THREE, MeshBuilder, ctx, facade: (o) => { const k = JSON.stringify(o); if (!mats.has(k)) mats.set(k, createFacade(ctx, o)); return mats.get(k); },
    /** cached, registered MeshStandard/Physical material */
    mat: (o) => { const k = 's' + JSON.stringify(o); if (!mats.has(k)) { const { pbr, scale, physical, ...p } = o, set = pbr ? ctx.assets.pbr(pbr) : {}; const m = new THREE[physical ? 'MeshPhysicalMaterial' : 'MeshStandardMaterial']({ roughness: 0.7, metalness: 0, ...set, ...p });
      if (pbr) { const s = m.userData.uvs = 1 / (scale || 2); m.onBeforeCompile = (sh) => { sh.vertexShader = sh.vertexShader.replace('#include <uv_vertex>', `#include <uv_vertex>\n#ifdef USE_MAP\nvMapUv*=${s.toFixed(5)};\n#endif\n#ifdef USE_NORMALMAP\nvNormalMapUv*=${s.toFixed(5)};\n#endif\n#ifdef USE_ROUGHNESSMAP\nvRoughnessMapUv*=${s.toFixed(5)};\n#endif\n#ifdef USE_METALNESSMAP\nvMetalnessMapUv*=${s.toFixed(5)};\n#endif\n#ifdef USE_AOMAP\nvAoMapUv*=${s.toFixed(5)};\n#endif`); }; m.customProgramCacheKey = () => 'uvs' + s; }
      m.userData.plain = !physical; mats.set(k, ctx.materials.register(m)); } return mats.get(k); } };
  const L = LANDMARKS.map(d => ({ d, near: null, far: null, state: '' })); let i = 0;
  const place = async (o, d) => { if (!o) return null; await ctx.terrain.load(Math.floor(d.x / 1024), Math.floor(d.z / 1024)); o.position.set(d.x, d.y ?? ctx.heightAt(d.x, d.z), d.z); o.updateMatrixWorld(true); o.traverse(m => { if (m.material) ctx.materials.register(m.material); }); return o; };
  // what a landmark paves can be stood on (its terrain first: at a tile's edge the coarse city-wide heights would be used)
  const floors = async (o, d) => { const t = [-90, 90].flatMap(a => [-90, 90].map(b => [Math.floor((d.x + a) / 1024), Math.floor((d.z + b) / 1024)])); await Promise.all(t.map(q => ctx.terrain.load(...q))); const F = await paving(o, ctx.heightAt); ctx.collision.removeKey('lmf:' + d.id); if (F.length) ctx.collision.addFloors('lmf:' + d.id, F); return o; };
  for (const { d } of L) { if (d.solids) ctx.collision.addSolids('lm:' + d.id, d.solids); if (d.floors) ctx.collision.addFloors('lm:' + d.id, d.floors); }
  if (!ctx.params.get('lm')) feet(ctx).then(m => m && group.add(m)).catch(e => console.warn('landmark feet', e));
  ctx.services.provide('landmarks', { list: LANDMARKS, lib });
  const api = { busy: true, update(dt) {
    const p = ctx.camera.position; let work = false;
    for (const e of L) { const d = e.d, r = Math.hypot(p.x - d.x, p.z - d.z), n = d.near ?? 1200, far = d.far ?? 30000, want = r > far ? '' : (!d.buildFar || r < (e.state === 'near' ? n * 1.15 : n)) ? 'near' : 'far';
      if (want !== e.state && !e.busy) { if (want && !e[want]) { if (work) { api.busy = true; continue; } work = true; e.busy = true; Promise.resolve().then(() => d[want === 'near' ? 'build' : 'buildFar'](lib, ctx)).then(o => place(o, d)).then(o => want === 'near' && o ? floors(o, d) : o).then(o => { if (o && (!d.update || d.moves)) try { for (const q of d.moves?.(o) || []) q?.traverse(m => { m.userData.dynamic = true; }); o.userData.merged = merge(o); } catch (x) { console.error('landmark merge', d.id, x); } e[want] = o; e.busy = false; }).catch(x => { console.error('landmark', d.id, x); e[want] = new THREE.Group(); e.busy = false; }); }
        else { if (e.state) { group.remove(e[e.state]); e[e.state].userData.merged?.show(false); } if (want) { group.add(e[want]); e[want].userData.merged?.show(true); } e.state = want; } }
      if (e.state === 'near' && d.update) d.update(dt, ctx, e.near); }
    api.busy = work || L.some(e => e.busy);
  } };
  return api;
}
