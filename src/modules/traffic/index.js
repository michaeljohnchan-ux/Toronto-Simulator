// Traffic: lane graph service `roads`, moving vehicles, parked cars, vehicle lights.
//   services.roads = { nearest, laneAt, route, signalState, walkState, signalsNear, vehiclesNear, takeVehicle, parkedNear, takeParked, addObstacles, edgesNear, network, sim }
import * as THREE from 'three';
import { TILE, clamp } from '../../core/util.js';
import { Network } from './network.js';
import { Sim } from './sim.js';
import { Fleet, Blobs, SHADE } from './render.js';
import { vehicleUniforms } from './material.js';
import { NightLights } from './lights.js';
import { FarTraffic } from './far.js';
import { Surface } from './surface.js';
import { parkedCars, fitParked } from './parked.js';
export const order = 30;
const STEP = 0.05;      // the simulation runs 20 times a second at any frame rate; drawing goes smoothly from one step to the next
export default async function create(ctx) {
  const net = new Network(ctx), sim = new Sim(net, ctx), root = new THREE.Group(), cars = new Fleet(ctx, root), blobs = new Blobs(ctx, root), stand = [], providers = new Set(); root.name = 'traffic'; ctx.scene.add(root); const night = new NightLights(ctx, root), far = new FarTraffic(ctx);
  const origin = new THREE.Vector3(1e9, 0, 0), last = new THREE.Vector3(1e9, 0, 0), frustum = new THREE.Frustum(), pm = new THREE.Matrix4(), v3 = new THREE.Vector3(), cam = ctx.camera; let fresh = true, parkedDirty = true, parkedCount = 0, frame = 0, acc = 0, last_h = STEP, since = 0;
  // ---- heights: every wheel stands on the surface that is drawn there
  const surf = new Surface(ctx); sim.surface = (x, z, r, b) => surf.at(x, z, r, b); let again = 0;
  sim.hidden = (x, y, z, d) => { v3.set(x, y, z); if (!frustum.containsPoint(v3)) return d > 45; if (d > 520) return true; const B = ctx.services.get('buildings'); if (d > 40 && B?.raycast) try { v3.sub(cam.position); const L = v3.length(); v3.multiplyScalar(1 / L); const h = B.raycast(cam.position, v3, L); const t = typeof h === 'number' ? h : h?.distance ?? h?.t; if (t > 0 && t < L - 3) return true; } catch { } return false; };
  // ---- service
  const api = {
    network: net, sim, nearest: (x, z, o) => net.nearest(x, z, o), laneAt: (x, z, y) => net.laneAt(x, z, y), route: (a, b) => net.route(a, b), signalState: (id) => net.signalState(id), walkState: (id, arm) => net.walkState(id, arm), signalsNear: (x, z, r) => net.signalsNear(x, z, r), edgesNear: (x, z, r, f) => net.edgesNear(x, z, r, f),
    /** moving vehicles within r: live objects {id,type,color,x,y,z,yaw,speed,dims,position}; do not modify */
    vehiclesNear(x, z, r) { const out = []; for (const c of sim.cars) if ((c.x - x) ** 2 + (c.z - z) ** 2 < r * r) out.push(c); return out; },
    /** remove a vehicle from traffic so that somebody else can own it */
    takeVehicle(v) { if (!v?.alive || !sim.cars.includes(v)) return null; const o = { type: v.type, color: v.color, x: v.x, y: v.y, z: v.z, yaw: v.yaw, speed: v.v }; sim.remove(v); return o; },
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
  const parkedTile = (T) => { T.cars = parkedCars(ctx, T); if (T.cars.length) solidsOf(T); };
  ctx.tiles.layer({ name: 'traffic', priority: 100, lods: [{ radius: 900, load: async (tx, tz, sg) => { const T = await net.load(tx, tz, sg); if (T) { parkedTile(T); parkedDirty = true; } return T; } }], unload: (T) => { net.unload(T); ctx.collision.removeKey(`parked:${T.tx}_${T.tz}`); parkedDirty = true; } });
  ctx.services.provide('roads', api); await Promise.all([night.init(), far.init()]);
  ctx.events.on('teleport', () => { fresh = true; }); const drawParked = () => {
    stand.length = 0; const px = cam.position.x, py = cam.position.y, pz = cam.position.z, R = 560 * ctx.quality.viewScale; parkedCount = 0; let budget = 80, left = 0, bad = null; again = 0;
    for (const T of net.tiles.values()) { if (!T.cars?.length || px < T.tx * TILE - R || px > (T.tx + 1) * TILE + R || pz < T.tz * TILE - R || pz > (T.tz + 1) * TILE + R) continue; const gen = surf.genOf(T.tx, T.tz); for (const c of T.cars) { const dx = c.x - px, dz = c.z - pz; if (Math.abs(dx) > R || Math.abs(dz) > R) continue; const d = Math.hypot(dx, dz, c.y - py); if (d > R) continue; if (c.fit !== gen && d < 480) { if (budget > 0) { budget--; if (!fitParked(surf, c)) again = surf.now + 2; if (c.bad) { (bad ||= new Set()).add(c); continue; } } else left++; } stand.push(c); parkedCount++; } }
    if (bad) for (const T of new Set([...bad].map(c => c.T))) { T.cars = T.cars.filter(c => !bad.has(c)); solidsOf(T); }
    parkedDirty = left > 0; last.copy(cam.position);
  };
  return {
    api, get busy() { return fresh || parkedDirty || ctx.tiles.layers.some(L => L.name === 'traffic' && [...L.tiles.values()].some(t => t.busy)); }, get stats() { return { moving: sim.cars.length, want: sim.want, parked: parkedCount, tiles: net.tiles.size }; },
    update(dt) {
      frame++; const p = cam.position, q = ctx.quality, env = ctx.env, alt = Math.max(0, p.y - ctx.heightAt(p.x, p.z)); net.t = env.uniforms.uTime.value; sim.max = q.cars; sim.R = clamp(420 + alt * 1.1, 420, 850); vehicleUniforms.uSalt.value = env.season === 'winter' ? 0.55 + 0.3 * env.snow : 0.1 + 0.12 * env.wet;
      if (Math.hypot(p.x - origin.x, p.z - origin.z) > 700) { origin.set(Math.round(p.x / 256) * 256, 0, Math.round(p.z / 256) * 256); root.position.copy(origin); root.updateMatrixWorld(true); parkedDirty = true; }
      frustum.setFromProjectionMatrix(pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); const loaded = net.tiles.size > 0 && net.tiles.has(Math.floor(p.x / TILE) + '_' + Math.floor(p.z / TILE)), busy = ctx.tiles.layers.some(L => L.name === 'traffic' && [...L.tiles.values()].some(t => t.busy));
      if (fresh && (loaded || frame > 600) && !busy) { sim.clear(); sim.cand = null; sim.populate(p.x, p.z, true); for (let i = 0; i < 120; i++) { net.t = env.uniforms.uTime.value - (120 - i) / 15; sim.step(1 / 15); } net.t = env.uniforms.uTime.value; fresh = false; parkedDirty = true; }
      { const g = surf.gen, t = surf.tiles; surf.tick(dt); if (surf.gen !== g || surf.tiles !== t || (again && surf.now > again)) parkedDirty = true; }
      if (!fresh) {
        acc += dt; since += dt; if (acc >= STEP * 0.98) { sim.nObst = 0; for (const f of providers) try { f(add); } catch (e) { providers.delete(f); console.error('traffic obstacle provider', e); } defaults();
          last_h = Math.min(acc, 0.1); sim.step(last_h); acc = 0; } if (since > 0.12) { since = 0; sim.candidates(p.x, p.z); sim.populate(p.x, p.z, false); sim.cull(p.x, p.z); }
      }
      const dark = env.night > 0.2 || env.rain > 0.2 || env.fog > 0.6, blink = env.elapsed % 0.72 < 0.38, CU = ctx.services.get('culling'), ox = origin.x, oz = origin.z; cars.begin(); blobs.begin(); night.begin(p); CU?.frame(); const k = Math.min(1, acc / last_h), S0 = SHADE[0] * cars.k, S1 = SHADE[1] * cars.k;
      // what can be seen: in the view and not behind a building. Shadows: everything around the camera, whatever it sees
      const seen = (x, y, z, D, d) => !CU || d < 12 || (CU.inView(x, y + 1, z, D.length * 0.55 + 0.5) && !(d > 25 && CU.hidden(x, y + D.height, z, D.length * 0.5)));
      for (const c of stand) { const D = c.D, d = Math.hypot(c.x - p.x, c.z - p.z, c.y - p.y), x = c.x - ox, z = c.z - oz; if (d < S1) cars.cast(c.type, D, d < S0, x, c.y, z, c.yaw, c.pitch, c.roll); if (!seen(c.x, c.y, c.z, D, d)) continue; cars.draw(c.type, D, d, x, c.y, z, c.yaw, c.pitch, c.roll, c.color, 0, c.code * 6, c.steer, c.code); if (d < 160) blobs.push(x, c.y, z, c.yaw, D.width, D.length, c.pitch, c.roll); }
      for (const c of sim.cars) { const w = c.view(k, last_h), d = Math.hypot(w.x - p.x, w.z - p.z, w.y - p.y), vis = seen(w.x, w.y, w.z, c.dims, d); if (d < S1) cars.cast(c.type, c.dims, d < S0, w.x - ox, w.y, w.z - oz, w.yaw, w.pitch, w.roll); if (!vis && !dark) continue; const s = c.signals(), T = c.dims; let m = 1024; if (dark || c.seed < 0.12) m |= 3; if (c.brake > 0) m |= 4; if (s && blink) m |= s < 0 ? 8 : 16; if (T.livery) m |= 256; if ((c.type === 'ambulance' || c.type === 'fire' || c.type === 'police') && c.seed < 0.3) m |= (env.elapsed * 3.2 + c.seed * 9) % 1 < 0.5 ? 64 : 128; if (dark && T.livery === 1) m |= 256;
        if (vis) cars.draw(c.type, T, d, w.x - ox, w.y, w.z - oz, w.yaw, w.pitch, w.roll, c.color, m, w.spin, w.steer, (T.livery || 0) + 8 + c.seed * 0.999); if (vis && d < 200) blobs.push(w.x - ox, w.y, w.z - oz, w.yaw, T.width, T.length, c.grade, c.tilt); night.car(w, d, m, dark); }
      cars.end(); blobs.end(); night.end(ox, oz); far.update(p, sim.R); if (parkedDirty || last.distanceToSquared(p) > 9) drawParked();
    },
  };
  function add(x, z, r, vx, vz) { sim.addObstacle(x, z, r, vx, vz); }
  function defaults() {
    const P = ctx.services.get('player'), pp = P?.position; if (pp && (P.mode === 'walk' || P.mode === 'drive') && Number.isFinite(pp.x)) { const car = P.car || P.vehicle; add(pp.x, pp.z, P.mode === 'drive' ? 1.3 : 0.45, car?.vx || 0, car?.vz || 0); }
    const T = ctx.services.get('transit')?.vehicles; if (T) for (const v of T) { const x = v.x ?? v.position?.x, z = v.z ?? v.position?.z; if (!Number.isFinite(x) || (x - cam.position.x) ** 2 + (z - cam.position.z) ** 2 > 90000 || v.underground || v.kind === 'subway' || v.kind === 'train') continue; const h = v.yaw ?? v.heading ?? 0, L = v.length ?? v.dims?.length ?? 12, s = Math.sin(h), c = -Math.cos(h), sp = v.speed || 0; for (let k = -L / 2 + 1.2; k <= L / 2; k += 3) add(x + s * k, z + c * k, 1.25, s * sp, c * sp); if (v.doorsOpen && v.kind === 'streetcar') add(x - s * (L / 2 + 1) - c * 3.2, z - c * (L / 2 + 1) + s * 3.2, 1.4, 0, 0); }
  }
}
