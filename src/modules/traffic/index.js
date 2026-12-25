// Traffic: lane graph service `roads`, moving vehicles, parked cars, vehicle lights.
//   services.roads = { nearest, laneAt, route, signalState, walkState, signalsNear, vehiclesNear, takeVehicle, parkedNear, takeParked, addObstacles, edgesNear, network, sim }
import * as THREE from 'three';
import { TILE, clamp, hash2 } from '../../core/util.js';
import { Network } from './network.js';
import { Sim } from './sim.js';
import { Fleet, Blobs, LOD } from './render.js';
import { TYPES, pickParked, pickColor } from './types.js';
import { vehicleUniforms } from './material.js';
import { rng } from '../../core/util.js';
import { NightLights } from './lights.js';
import { FarTraffic } from './far.js';
export const order = 30;
export default async function create(ctx) {
  const net = new Network(ctx), sim = new Sim(net, ctx), root = new THREE.Group(), cars = new Fleet(ctx, root, true), still = new Fleet(ctx, root, false), blobs = new Blobs(ctx, root), blobsP = new Blobs(ctx, root), providers = new Set(); root.name = 'traffic'; ctx.scene.add(root); const night = new NightLights(ctx, root), far = new FarTraffic(ctx);
  const origin = new THREE.Vector3(1e9, 0, 0), last = new THREE.Vector3(1e9, 0, 0), frustum = new THREE.Frustum(), pm = new THREE.Matrix4(), v3 = new THREE.Vector3(), cam = ctx.camera; let fresh = true, parkedDirty = true, parkedCount = 0, frame = 0, acc = 0;
  // ---- heights: bridges and tunnels follow the graph, everything else the terrain
  sim.height = (c, o) => { const l = c.lane.conn ? c.lane.B : c.lane, fl = l.edge.fl & 3; if (fl) return o[2]; const g = ctx.heightAt(o[0], o[1]); return Math.abs(g - o[2]) > 0.9 ? o[2] : g; };
  sim.hidden = (x, y, z, d) => { v3.set(x, y, z); if (!frustum.containsPoint(v3)) return d > 45; if (d > 520) return true; const B = ctx.services.get('buildings'); if (d > 40 && B?.raycast) try { v3.sub(cam.position); const L = v3.length(); v3.multiplyScalar(1 / L); const h = B.raycast(cam.position, v3, L); const t = typeof h === 'number' ? h : h?.distance ?? h?.t; if (t > 0 && t < L - 3) return true; } catch { } return false; };
  // ---- service
  const api = {
    network: net, sim, nearest: (x, z, o) => net.nearest(x, z, o), laneAt: (x, z, y) => net.laneAt(x, z, y), route: (a, b) => net.route(a, b), signalState: (id) => net.signalState(id), walkState: (id, arm) => net.walkState(id, arm), signalsNear: (x, z, r) => net.signalsNear(x, z, r), edgesNear: (x, z, r, f) => net.edgesNear(x, z, r, f),
    /** moving vehicles within r: live objects {id,type,color,x,y,z,yaw,speed,dims,position}; do not modify */
    vehiclesNear(x, z, r) { const out = []; for (const c of sim.cars) if ((c.x - x) ** 2 + (c.z - z) ** 2 < r * r) out.push(c); return out; },
    /** remove a vehicle from traffic so that somebody else can own it */
    takeVehicle(v) { if (!v?.alive || !sim.cars.includes(v)) return null; const o = { type: v.dims.base || v.type, color: v.color, x: v.x, y: v.y, z: v.z, yaw: v.yaw, speed: v.v }; sim.remove(v); return o; },
    /** parked cars within r: live objects {x,y,z,yaw,type,color,D} */
    parkedNear(x, z, r) { const out = []; for (const T of net.tiles.values()) { if (!T.cars || x < T.tx * TILE - r || x > (T.tx + 1) * TILE + r || z < T.tz * TILE - r || z > (T.tz + 1) * TILE + r) continue; for (const c of T.cars) if ((c.x - x) ** 2 + (c.z - z) ** 2 < r * r) out.push(c); } return out; },
    /** somebody drives a parked car away: stops drawing it and frees its collision box. null if it is already gone */
    takeParked(c) { const T = c?.T, i = T?.cars ? T.cars.indexOf(c) : -1; if (i < 0 || !net.tiles.has(T.tx + '_' + T.tz)) return null; T.cars.splice(i, 1); solidsOf(T); parkedDirty = true; return { type: c.type, color: c.color, x: c.x, y: c.y, z: c.z, yaw: c.yaw }; },
    /** fn(add) is called every frame; add(x, z, radius, vx, vz) marks something vehicles must not hit. Returns remove(). */
    addObstacles(fn) { providers.add(fn); return () => providers.delete(fn); },
  };
  await net.init();
  // ---- parked cars
  const solidsOf = (T) => { const k = `parked:${T.tx}_${T.tz}`; ctx.collision.removeKey(k); ctx.collision.addSolids(k, T.cars.map(c => c.solid)); };
  const parkedTile = (T) => { const d = T.parked, n = d?.x.length || 0; T.cars = []; if (!n) return; const r = rng(T.tx * 7919 + T.tz * 104729 + 5), x0 = T.tx * TILE, z0 = T.tz * TILE; for (let i = 0; i < n; i++) { const x = x0 + d.x[i] / 64, z = z0 + d.z[i] / 64, yaw = d.h[i] / 256 * Math.PI * 2, type = pickParked(r(), d.k[i] / 80), D = TYPES[type], color = pickColor(type, r), seed = r(); if (ctx.exclusions.has('furniture', x, z) || ctx.exclusions.has('building', x, z)) continue; const s = Math.sin(yaw), c = Math.cos(yaw), wb = D.wheelbase / 2, a = ctx.heightAt(x + s * wb, z - c * wb), b = ctx.heightAt(x - s * wb, z + c * wb), y = (a + b) / 2; const hw = D.width / 2, hl = D.length / 2, solid = { poly: [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([p, q]) => [x + c * hw * p + s * hl * q, z + s * hw * p - c * hl * q]), y0: y - 0.5, y1: y + D.height }; T.cars.push({ T, solid, x, y, z, yaw, pitch: Math.atan2(a - b, D.wheelbase), type, color, D, code: seed * 0.999, steer: (hash2(i, T.tx) - 0.5) * 0.5 }); } solidsOf(T); };
  ctx.tiles.layer({ name: 'traffic', priority: 100, lods: [{ radius: 900, load: async (tx, tz, sg) => { const T = await net.load(tx, tz, sg); if (T) { parkedTile(T); parkedDirty = true; } return T; } }], unload: (T) => { net.unload(T); ctx.collision.removeKey(`parked:${T.tx}_${T.tz}`); parkedDirty = true; } });
  ctx.services.provide('roads', api); await Promise.all([night.init(), far.init()]);
  ctx.events.on('teleport', () => { fresh = true; }); const drawParked = () => {
    still.begin(); blobsP.begin(); const px = cam.position.x, py = cam.position.y, pz = cam.position.z, R = 560 * ctx.quality.viewScale, ox = origin.x, oz = origin.z; parkedCount = 0;
    for (const T of net.tiles.values()) for (const c of T.cars || []) { const dx = c.x - px, dz = c.z - pz; if (Math.abs(dx) > R || Math.abs(dz) > R) continue; const d = Math.hypot(dx, dz, c.y - py); if (d > R) continue; const l = d < LOD[0] ? 0 : d < LOD[1] ? 1 : d < LOD[2] ? 2 : 3, b = still.batch(c.type, l); if (!b) continue; b.push(c.x - ox, c.y, c.z - oz, c.yaw, c.pitch, 0, c.color, 0, c.code * 6, c.steer, c.code); if (d < 220) blobsP.push(c.x - ox, c.y, c.z - oz, c.yaw, c.D.width, c.D.length, c.pitch); parkedCount++; }
    still.end(); blobsP.end(); parkedDirty = still.pending > 0; still.pending = 0; last.copy(cam.position);
  };
  return {
    api, get busy() { return fresh || parkedDirty || ctx.tiles.layers.some(L => L.name === 'traffic' && [...L.tiles.values()].some(t => t.busy)); }, get stats() { return { moving: sim.cars.length, want: sim.want, parked: parkedCount, tiles: net.tiles.size }; },
    update(dt) {
      frame++; const p = cam.position, q = ctx.quality, env = ctx.env, alt = Math.max(0, p.y - ctx.heightAt(p.x, p.z)); net.t = env.uniforms.uTime.value; sim.max = q.cars; sim.R = clamp(420 + alt * 1.1, 420, 850); vehicleUniforms.uSalt.value = env.season === 'winter' ? 0.55 + 0.3 * env.snow : 0.1 + 0.12 * env.wet;
      if (Math.hypot(p.x - origin.x, p.z - origin.z) > 700) { origin.set(Math.round(p.x / 256) * 256, 0, Math.round(p.z / 256) * 256); root.position.copy(origin); root.updateMatrixWorld(true); parkedDirty = true; }
      frustum.setFromProjectionMatrix(pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); const loaded = net.tiles.size > 0 && net.tiles.has(Math.floor(p.x / TILE) + '_' + Math.floor(p.z / TILE)), busy = ctx.tiles.layers.some(L => L.name === 'traffic' && [...L.tiles.values()].some(t => t.busy));
      if (fresh && (loaded || frame > 600) && !busy) { sim.clear(); sim.cand = null; sim.populate(p.x, p.z, true); for (let i = 0; i < 120; i++) { net.t = env.uniforms.uTime.value - (120 - i) / 15; sim.step(1 / 15); } net.t = env.uniforms.uTime.value; fresh = false; parkedDirty = true; }
      if (!fresh) {
        sim.nObst = 0; for (const f of providers) try { f(add); } catch (e) { providers.delete(f); console.error('traffic obstacle provider', e); } defaults();
        acc = Math.min(acc + dt, 0.12); while (acc > 0.001) { const h = Math.min(acc, 0.05); sim.step(h); acc -= h; } if (frame % 7 === 0) { sim.candidates(p.x, p.z); sim.populate(p.x, p.z, false); sim.cull(p.x, p.z); }
      }
      const dark = env.night > 0.2 || env.rain > 0.2 || env.fog > 0.6, blink = env.elapsed % 0.72 < 0.38, ox = origin.x, oz = origin.z; cars.begin(); blobs.begin(); night.begin(p);
      for (const c of sim.cars) { const d = Math.hypot(c.x - p.x, c.z - p.z, c.y - p.y), l = d < LOD[0] ? 0 : d < LOD[1] ? 1 : d < LOD[2] ? 2 : 3, b = cars.batch(c.type, l); if (!b) continue; const s = c.signals(), T = c.dims; let m = 1024; if (dark || c.seed < 0.12) m |= 3; if (c.brake > 0) m |= 4; if (s && blink) m |= s < 0 ? 8 : 16; if (T.livery) m |= 256; if ((c.type === 'ambulance' || c.type === 'fire' || c.type === 'police') && c.seed < 0.3) m |= (env.elapsed * 3.2 + c.seed * 9) % 1 < 0.5 ? 64 : 128; if (dark && T.livery === 1) m |= 256;
        b.push(c.x - ox, c.y, c.z - oz, c.yaw, c.pitch + c.grade, c.roll, c.color, m, c.spin, c.steer, (T.livery || 0) + 8 + c.seed * 0.999); if (d < 260) blobs.push(c.x - ox, c.y, c.z - oz, c.yaw, T.width, T.length, c.grade); night.car(c, d, m, dark); }
      cars.end(); blobs.end(); night.end(ox, oz); far.update(p, sim.R); if (parkedDirty || last.distanceToSquared(p) > 9) drawParked();
    },
  };
  function add(x, z, r, vx, vz) { sim.addObstacle(x, z, r, vx, vz); }
  function defaults() {
    const P = ctx.services.get('player'), pp = P?.position; if (pp && (P.mode === 'walk' || P.mode === 'drive') && Number.isFinite(pp.x)) { const car = P.car || P.vehicle; add(pp.x, pp.z, P.mode === 'drive' ? 1.3 : 0.45, car?.vx || 0, car?.vz || 0); }
    const T = ctx.services.get('transit')?.vehicles; if (T) for (const v of T) { const x = v.x ?? v.position?.x, z = v.z ?? v.position?.z; if (!Number.isFinite(x) || (x - cam.position.x) ** 2 + (z - cam.position.z) ** 2 > 90000 || v.underground || v.kind === 'subway' || v.kind === 'train') continue; const h = v.yaw ?? v.heading ?? 0, L = v.length ?? v.dims?.length ?? 12, s = Math.sin(h), c = -Math.cos(h), sp = v.speed || 0; for (let k = -L / 2 + 1.2; k <= L / 2; k += 3) add(x + s * k, z + c * k, 1.25, s * sp, c * sp); if (v.doorsOpen && v.kind === 'streetcar') add(x - s * (L / 2 + 1) - c * 3.2, z - c * (L / 2 + 1) + s * 3.2, 1.4, 0, 0); }
  }
}
