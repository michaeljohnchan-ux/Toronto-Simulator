/* BOATS. Island ferries on their real routes (rideable), water taxis, tour boats, sailboats, kayaks, boats moored where the lidar saw them,
   tall ship at Harbourfront, laker at Redpath Sugar, gulls, geese and swans. All share one material. services.boats = { ferries, list } */
import * as THREE from 'three';
import { clamp, rng } from '../../core/util.js';
import { edgeDist } from '../../core/edge.js';
import { MODELS, boatMaterial, ferry } from './models.js';
import { Wakes } from './wakes.js';
export const order = 88;     // before the water module draws its mirror
const ROUTES = {   // Overture ferry lines, dock -> dock. The Islands lie beyond the edge of the map: the ferries sail into the mist there and come back out of it on time
  hanlans: [[982, 240], [1017, 301], [1044, 361], [1047, 405], [1013, 476], [937, 561], [869, 637], [811, 700], [721, 798], [622, 915], [480, 1069], [279, 1294], [-39, 1523], [-81, 1565], [-99, 1593], [-126, 1628], [-130, 1633]],
  centre: [[967, 248], [989, 292], [1019, 367], [1052, 497], [1062, 580], [1073, 663], [1068, 770], [1050, 854], [1034, 964], [1005, 1160], [977, 1342], [981, 1412], [983, 1456], [975, 1520], [959, 1579], [929, 1704], [885, 1828], [836, 1962], [797, 2106], [789, 2142], [758, 2185], [741, 2218]],
  wards: [[951, 257], [984, 321], [1076, 403], [1168, 543], [1273, 607], [1540, 703], [1897, 800], [1965, 838], [2127, 1044], [2252, 1148], [2387, 1192]],
};
const FERRIES = [['Sam McBride', 'mcbride', 'centre', 0, "Centre Island"], ['Trillium', 'trillium', 'centre', .5, 'Centre Island'], ['William Inglis', 'inglis', 'hanlans', .12, "Hanlan's Point"], ['Ongiara', 'ongiara', 'wards', .3, "Ward's Island"]];

export default async function create(ctx) {
  const { scene, env, camera } = ctx, lowQ = ctx.quality.name === 'low', root = new THREE.Group(); root.name = 'boats'; scene.add(root); const mat = boatMaterial(ctx), inst = { busy: true, update() { } };
  const water = ctx.services.get('water') || await Promise.race([ctx.services.when('water'), new Promise(r => ctx.events.on('loaded', () => r(null))), new Promise(r => setTimeout(r, 20000, null))]); if (!water) { inst.busy = false; return inst; }
  const wakes = new Wakes(ctx, water.uniforms), sdf = water.lakeSDF, R = rng(1793), geos = {}; const geo = (k) => geos[k] ||= MODELS[k]();
  const O = new THREE.Object3D(); O.rotation.order = 'YXZ'; const yawOf = (dx, dz) => Math.atan2(-dx, -dz);
  const add = (g, x, z, yaw, reflect) => { const m = new THREE.Mesh(g, mat); m.position.set(x, 0, z); m.rotation.y = yaw; m.castShadow = m.receiveShadow = true; m.userData.reflect = reflect; root.add(m); return m; };
  // every kind has a near batch (full model, casts shadows, mirrored) and a far batch (low model, neither). Boats are culled one by one.
  const NEAR = lowQ ? 110 : 170, SHADOW = 260, batches = [], fr = new THREE.Frustum(), pm = new THREE.Matrix4(), sph = new THREE.Sphere();
  const batch = (g, n, near) => { const m = new THREE.InstancedMesh(g, mat, n); m.count = 0; m.visible = false; m.castShadow = near; m.receiveShadow = near; m.name = near ? 'boats-near' : 'boats-far'; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.userData.reflect = near; m.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1); m.bb = new THREE.Box3(); root.add(m); batches.push(m); return m; };
  const put = (m, x, y, z, yaw, pitch = 0, roll = 0, s = 1) => { if (m.count >= m.instanceMatrix.count) return; O.position.set(x, y, z); O.rotation.set(pitch, yaw, roll); O.scale.setScalar(s); O.updateMatrix(); m.setMatrixAt(m.count++, O.matrix); m.bb.expandByPoint(O.position); };
  const inView = (x, y, z, r) => { sph.center.set(x, y, z); sph.radius = r; return fr.intersectsSphere(sph); };
  const reset = () => { for (const m of batches) { m.count = 0; m.bb.makeEmpty(); } }, commit = () => { for (const m of batches) { m.visible = m.count > 0; if (!m.visible) continue; m.bb.getBoundingSphere(m.boundingSphere); m.boundingSphere.radius += 18; m.instanceMatrix.clearUpdateRanges(); m.instanceMatrix.addUpdateRange(0, m.count * 16); m.instanceMatrix.needsUpdate = true; } };
  // ---- static big ships
  add(geo('laker'), 1506, -51, Math.asin(.445), true).name = 'laker'; const tall = add(geo('tall'), 0, 0, 0, true), tour = [];
  { // tall ship along the quay just east of Simcoe Slip; tour boats along Queens Quay. Slide each away from the wall until the hull is clear.
    const quay = (x, z, half) => { let gx = sdf(x + 4, z) - sdf(x - 4, z), gz = sdf(x, z + 4) - sdf(x, z - 4); const l = Math.hypot(gx, gz) || 1; gx /= l; gz /= l; for (let i = 0; i < 60 && sdf(x, z) < half; i++) { x += gx; z += gz; } return [x, z, yawOf(-gz, gx)]; };
    const t = quay(420, 505, 5.5); tall.position.set(t[0], 0, t[1]); tall.rotation.y = t[2]; for (const [x, z] of [[345, 535], [735, 415], [820, 380]]) { const q = quay(x, z, 5.2); add(geo('tour'), q[0], q[1], q[2], true); } }

  // ---- ferries: position is a pure function of the clock, so every visitor to a time sees the same boat
  const ferries = FERRIES.map(([name, kind, route, ph, to], i) => {
    const f = ferry(name, kind), g = f.group, body = new THREE.Mesh(f.geo, mat); body.castShadow = body.receiveShadow = true; body.userData.reflect = true; g.add(body); for (const c of g.children) if (c.material !== mat) { ctx.materials.register(c.material); c.userData.reflect = true; } g.rotation.order = 'YXZ'; root.add(g);
    const { L, W } = g.userData, cv = new THREE.CatmullRomCurve3(ROUTES[route].map(p => new THREE.Vector3(p[0], 0, p[1])), false, 'centripetal'), N = 400, P = cv.getSpacedPoints(N), len = cv.getLength(); let a = 0, b = N; while (a < N / 3 && (sdf(P[a].x, P[a].z) < W * .55 || Math.hypot(P[a].x - P[0].x, P[a].z - P[0].z) < L * .5 + 1)) a++; while (b > N * .66 && (sdf(P[b].x, P[b].z) < W * .55 || Math.hypot(P[b].x - P[N].x, P[b].z - P[N].z) < L * .5 + 1)) b--;
    const D = len * (b - a) / N, V = kind === 'trillium' ? 4.2 : 5.2, ramp = 26, run = D / V + ramp, dwell = 150, T = 2 * (run + dwell), o = { name, to, kind, object: g, L, W, v: 0, docked: true, s: 0, dir: 1, clock: ph * T };
    const at = (s, out) => { const u = a + clamp(s / D) * (b - a), k = Math.min(N - 1, Math.floor(u)), t = u - k; return out.lerpVectors(P[k], P[k + 1], t); }, p0 = new THREE.Vector3(), p1 = new THREE.Vector3();
    o.step = (dt) => { o.clock = (o.clock + dt) % T; let t = o.clock, back = t > T / 2; if (back) t -= T / 2; const m = clamp(t - dwell, 0, run), acc = V / ramp; let s = m < ramp ? acc * m * m / 2 : m > run - ramp ? D - acc * (run - m) ** 2 / 2 : V * (m - ramp / 2); o.v = m <= 0 || m >= run ? 0 : Math.min(V, acc * m, acc * (run - m)); o.docked = o.v === 0 ? (back ? 'island' : 'city') : null; o.eta = dwell - t; o.dir = back ? -1 : 1; if (back) s = D - s; at(s, p0); at(Math.max(0, s - 6), O.position); at(Math.min(D, s + 6), p1); p1.sub(O.position); o.dx = p1.x / (Math.hypot(p1.x, p1.z) || 1); o.dz = p1.z / (Math.hypot(p1.x, p1.z) || 1);
      o.away = edgeDist(p0.x, p0.z) < -L * .6; const h = water.surfaceY(p0.x, p0.z) || 0, e = env.elapsed; g.position.set(p0.x, h * .3, p0.z); g.rotation.set(.0035 * Math.sin(e * .7 + i), yawOf(o.dx, o.dz), .006 * Math.sin(e * .55 + i * 2)); };
    o.step(0); const ends = { city: [P[0].x, P[0].z], island: [P[N].x, P[N].z] }; for (const k in ends) { let [x, z] = ends[k], q = k === 'city' ? P[a] : P[b], dx = x - q.x, dz = z - q.z, l = Math.hypot(dx, dz) || 1, n = 0; while (sdf(x, z) > -3 && n++ < 40) { x += dx / l; z += dz / l; } ends[k] = [x, z]; }
    const w = new THREE.Vector3(), ride = { object: g, seat: g.userData.seat, bounds: g.userData.bounds, name: `the ${name} to ${to}`, canExit: () => !!o.docked, exitMessage: 'The ferry is under way. You can get off at the dock.', exit: () => { const e = ends[o.docked || 'city']; return [e[0], ctx.heightAt(e[0], e[1]), e[1]]; } }; o.ride = ride; o.ends = ends;
    ctx.interact.add({ id: 'ferry-' + kind, pos: () => { if (!o.docked || edgeDist(...ends[o.docked]) < 60) return [g.position.x, -500, g.position.z]; const e = ends[o.docked]; w.set(e[0], 0, e[1]); return [w.x, ctx.heightAt(w.x, w.z) + 1, w.z]; }, radius: 26, get label() { return `Board the ${name} (${o.docked === 'city' ? to : 'Jack Layton Ferry Terminal'})`; }, onUse: () => ctx.services.get('player')?.attach(ride) }); return o;
  });

  // ---- free-roaming craft: steer away from shore and wander
  const LIVE = [], open = (x, z) => Math.min(sdf(x, z), edgeDist(x, z) - 40); const roam = (k, n, areas, v, clear, scale) => { for (let i = 0, t = 0; i < n && t < 4000; t++) { const [x0, z0, x1, z1] = areas[i % areas.length], x = x0 + R() * (x1 - x0), z = z0 + R() * (z1 - z0); if (open(x, z) < clear * 1.3) continue; LIVE.push({ k, x, z, a: R() * 6.28, v: v * (.8 + R() * .4), clear, ph: R() * 100, s: scale || 1, n: 0, want: R() * 6.28 }); i++; } };
  const bay = [[-500, 420, 2100, 980]]; roam('sailing', lowQ ? 5 : 11, bay, 2.4, 45, 1); roam('motor', lowQ ? 2 : 4, bay, 5, 60); roam('taxi', lowQ ? 2 : 4, bay, 6.5, 40); roam('kayak', lowQ ? 4 : 9, [[-600, 380, 900, 700]], 1.1, 9); roam('tour', 1, bay, 3.4, 90);
  // ---- moored boats and birds
  const moor = await ctx.loadPack('data/water/boats.bin'), FAR = lowQ ? 1500 : 3000, kinds = { sailMoored: [70, 700, 'sailMooredLow'], motor: [70, 400, 'motorLow'], sailing: [14, 30, 'sailingLow'], taxi: [8, 8], kayak: [24, 0], tour: [3, 3] }, N = {}, F = {};
  for (const k in kinds) { const [a, b, l] = kinds[k]; N[k] = batch(geo(k), a, true); F[k] = b ? batch(geo(l || k), b, false) : null; } const birds = {}; for (const [k, n] of [['gull', 90], ['goose', 70], ['swan', 16]]) { birds[k] = batch(geo(k), n, false); birds[k].name = 'birds'; }
  /** one boat into the right batch, or nowhere */
  const boat = (k, d, x, y, z, yaw, pitch, roll, s) => { const see = inView(x, 5, z, 11 * (s || 1)); if (d < NEAR && (see || d < 60)) put(N[k], x, y, z, yaw, pitch, roll, s); else if (see && F[k]) put(F[k], x, y, z, yaw, pitch, roll, s); };
  let mx = 1e9, mz = 1e9; const order_ = [];
  const remoor = () => { const p = camera.position; mx = p.x; mz = p.z; order_.length = 0; if (!moor) return; const winter = env.season === 'winter'; for (let i = 0; i < moor.x.length; i++) { const d = Math.hypot(moor.x[i] - mx, moor.z[i] - mz); if (d < FAR && !(winter && i % 7) && edgeDist(moor.x[i], moor.z[i]) > -10) order_.push([d, i]); } order_.sort((a, b) => a[0] - b[0]); };
  const drawMoored = () => { const p = camera.position; for (const [, i] of order_) { const x = moor.x[i], z = moor.z[i], th = moor.yaw[i]; boat(moor.sail[i] ? 'sailMoored' : 'motor', Math.hypot(x - p.x, z - p.z), x, 0, z, Math.atan2(-Math.cos(th), -Math.sin(th)), 0, 0, clamp(moor.len[i] / 10, .55, 1.6)); } };
  const B = []; for (let i = 0; i < (lowQ ? 40 : 80); i++) B.push({ r: 12 + R() * 60, h: 4 + R() * 26, w: (R() < .5 ? -1 : 1) * (.12 + R() * .16), p: R() * 6.28, f: i % 6 }); const flock = Array.from({ length: 6 }, () => ({ x: 1e9, z: 0 })), floaters = [];
  const reflock = () => { const p = camera.position; for (const f of flock) { if (Math.hypot(f.x - p.x, f.z - p.z) < 420) continue; f.x = 1e9; for (let t = 0; t < 12; t++) { const a = Math.random() * 6.28, r = 40 + Math.random() * 260, x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r, s = sdf(x, z); if (s > -25 && s < 160) { f.x = x; f.z = z; break; } } }
    for (let i = floaters.length - 1; i >= 0; i--) if (Math.hypot(floaters[i].x - p.x, floaters[i].z - p.z) > 330) floaters.splice(i, 1); for (let t = 0; t < 10 && floaters.length < (lowQ ? 24 : 56); t++) { const a = Math.random() * 6.28, r = 18 + Math.random() * 200, x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r, s = sdf(x, z); if (s < 2.5 || s > 45) continue; const k = Math.random() < .55 ? 'goose' : Math.random() < .5 ? 'swan' : 'gull', n = k === 'goose' ? 6 : k === 'swan' ? 2 : 4; for (let i = 0; i < n; i++) { const X = x + (Math.random() - .5) * 9, Z = z + (Math.random() - .5) * 9; if (sdf(X, Z) > 1) floaters.push({ k, x: X, z: Z, a: a + Math.random(), s: .85 + Math.random() * .3 }); } } };
  let slow = 9; const day = () => env.sunDir.y > -.05, live = { sailing: 1, motor: 1, taxi: 1, kayak: 1, tour: 1 };
  inst.ferries = ferries; ctx.services.provide('boats', { ferries, list: LIVE });
  const big = [...ferries.map(f => f.object), ...root.children.filter(o => o.isMesh && !o.isInstancedMesh)]; let since = 9;
  inst.update = (dt) => {
    const p = camera.position; since += dt;
    // out of sight of the lake (street level inland): keep the clocks running, draw nothing
    const hide = sdf(p.x, p.z) < -350 && p.y - ctx.heightAt(p.x, p.z) < 25; if (hide) { root.visible = false; water.uniforms.uWakeR.value.w = 0; if (since > .5) { since = 0; for (const f of ferries) f.step(0); } for (const f of ferries) f.clock += dt; return; } root.visible = true;
    slow += dt; if (slow > 1.5) { slow = 0; if (Math.hypot(p.x - mx, p.z - mz) > 120) remoor(); if (p.y < 250) reflock(); }
    camera.updateMatrixWorld(); fr.setFromProjectionMatrix(pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem, camera.reversedDepth); reset(); drawMoored();
    for (const o of big) { const d = Math.hypot(o.position.x - p.x, p.y, o.position.z - p.z), sh = d < SHADOW, rf = d < 1000; if (o.shd !== sh) { o.shd = sh; o.traverse(q => { if (q.isMesh) q.castShadow = sh; }); } if (o.rfl !== rf) { o.rfl = rf; o.traverse(q => { if (q.isMesh) q.userData.reflect = rf; }); } o.visible = d < 9000 && !o.userData.away; }
    wakes.begin(); for (const f of ferries) { f.step(dt); f.object.userData.away = f.away; if (f.v > .5 && !f.away) { const s = f.dir; wakes.add(f.object.position.x, f.object.position.z, f.dx * s, f.dz * s, f.L, f.W, f.v); } }
    const wd = Math.atan2(env.wind.y, env.wind.x), U = env.wind.length(), out = env.season !== 'winter' && env.rain < .5 && U < 13;
    for (const b of LIVE) { if (!out && b.k !== 'taxi') continue; if (!day() && (b.k === 'sailing' || b.k === 'kayak')) continue; const d = Math.hypot(b.x - p.x, b.z - p.z); b.n -= dt; if (b.n <= 0) { b.n = 1 + (b.ph % 1); const c = b.clear, s = open(b.x + Math.cos(b.a) * c * 2, b.z + Math.sin(b.a) * c * 2); if (s < c) { const l = open(b.x + Math.cos(b.a - 1) * c * 1.6, b.z + Math.sin(b.a - 1) * c * 1.6), r = open(b.x + Math.cos(b.a + 1) * c * 1.6, b.z + Math.sin(b.a + 1) * c * 1.6); b.want = b.a + (l > r ? -1.3 : 1.3); } else if (Math.random() < .06) b.want = b.a + (Math.random() - .5) * 1.4;
        if (b.k === 'sailing') { let q = b.want - (wd + Math.PI); q = Math.atan2(Math.sin(q), Math.cos(q)); if (Math.abs(q) < .75) b.want = wd + Math.PI + (q < 0 ? -.8 : .8); } }
      let q = b.want - b.a; q = Math.atan2(Math.sin(q), Math.cos(q)); const turn = clamp(q, -.35, .35) * Math.min(1, b.v / 14 + .25); b.a += turn * dt; const c = Math.cos(b.a), s = Math.sin(b.a), v = b.k === 'sailing' ? b.v * clamp(U / 5, .3, 1.4) : b.v; if (open(b.x + c * 6, b.z + s * 6) > 3) { b.x += c * v * dt; b.z += s * v * dt; }
      if (d > 7000) continue; const y = d < 900 ? water.surfaceY(b.x, b.z) || 0 : 0, side = Math.sin(wd - b.a), heel = b.k === 'sailing' ? -side * clamp(U * .035, .04, .38) : -turn * .5 + .02 * Math.sin(env.elapsed * 1.4 + b.ph); boat(b.k, d, b.x, y * .85, b.z, yawOf(c, s), b.k === 'taxi' || b.k === 'motor' ? .045 : .012 * Math.sin(env.elapsed + b.ph), heel); if (b.k !== 'kayak' || d < 80) wakes.add(b.x, b.z, c, s, b.k === 'tour' ? 30 : 10, b.k === 'tour' ? 7 : b.k === 'kayak' ? .6 : 2.6, v); }
    if (p.y < 250 && env.night < .8) { const e = env.elapsed; for (const b of B) { const f = flock[b.f]; if (f.x > 1e8) continue; const a = b.p + e * b.w * 1.6, dx = -Math.sin(a) * Math.sign(b.w), dz = Math.cos(a) * Math.sign(b.w); put(birds.gull, f.x + Math.cos(a) * b.r, b.h + 2 * Math.sin(e * .4 + b.p), f.z + Math.sin(a) * b.r, yawOf(dx, dz), 0, .3 * Math.sign(b.w), 1.05); }
      for (const f of floaters) { f.a += .05 * Math.sin(e * .3 + f.x) * dt; const c = Math.cos(f.a), s = Math.sin(f.a), v = f.k === 'gull' ? .02 : .12; if (sdf(f.x + c, f.z + s) > 1.2) { f.x += c * v * dt; f.z += s * v * dt; } else f.a += dt; if (f.k !== 'gull' && inView(f.x, 0, f.z, 1)) put(birds[f.k], f.x, water.surfaceY(f.x, f.z) || 0, f.z, yawOf(c, s), 0, 0, f.s); } }
    commit();
    wakes.render();
  };
  inst.busy = false; inst.update(0); return inst;
}
