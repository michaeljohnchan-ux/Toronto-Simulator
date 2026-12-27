// Transit: the whole TTC / GO / UP fleet runs on its timetable city-wide; vehicles near the camera get signals, queues, doors and full models, and can be ridden.
import * as THREE from 'three';
import { loadNet } from './net.js';
import { TYPES, section } from './types.js';
import { Signs, makeMaterials } from './material.js';
import { hash2, clamp } from '../../core/util.js';
import { createStations } from './stations.js';
import { tramFrames } from './tram.js';
import { createPortals } from './portals.js';
import { edgeDist, fade } from '../../core/edge.js';
export const order = 46;
const MAXI = 900, NEAR = 650, O = () => ({ x: 0, y: 0, z: 0, dx: 0, dz: -1, f: 0 });
const VERB = { streetcar: '', bus: '', subway: 'Line ', lrt: 'Line ', go: 'GO ', up: '', via: '', freight: '' };

export default async function create(ctx) {
  const routes = await loadNet(ctx); if (!routes) { console.warn('transit: no network data'); return {}; }
  const { events, services, env, camera } = ctx, signs = new Signs(), M = makeMaterials(ctx, signs), group = new THREE.Group(); group.name = 'transit'; ctx.scene.add(group);

  // ---------------------------------------------------------------- fleet
  // fleet: every vehicle of the timetable. vehicles: those on the map now (v.out = false); only these are simulated, drawn and listed
  const fleet = [], vehicles = [], byId = new Map(); for (const r of routes) r.vs = [];
  for (const r of routes) for (let k = 0; k < r.n; k++) { const guest = r.guest && k % 5 === 2 ? r.guest : null, v = { id: `${r.id}-${k + 1}`, route: r, mode: r.mode, kind: r.mode, type: TYPES[guest || r.veh], colour: r.colour, name: `${VERB[r.mode]}${r.short.length > 2 && r.mode === 'go' ? '' : ''}${r.id} ${r.name}`, phase: (k + hash2(r.id.length * 31 + r.id.charCodeAt(0) * 7 + r.id.charCodeAt(r.id.length - 1), 5)) * r.period / r.n, i: 0, leg: 0, s: 0, v: 0, dwell: -1, left: 0, doors: 0, x: 0, y: 0, z: 0, heading: 0, f: 0, near: false, headsign: '', stuck: 0, sec: [], n: fleet.length, out: true }; if (['go', 'up', 'via', 'freight'].includes(r.mode)) v.name = r.mode === 'go' ? `GO ${r.name}` : r.name; if (r.phi != null) v.phase = r.phi + k * r.period / r.n; fleet.push(v); r.vs.push(v); byId.set(v.id, v); }
  const setOut = (v, on) => { if (v.out === on) return; v.out = on; if (on) { const i = vehicles.indexOf(v); if (i >= 0) { vehicles[i] = vehicles.at(-1); vehicles.pop(); } } else vehicles.push(v); };
  // ---------------------------------------------------------------- stops (one entry per pole / platform)
  const stops = []; { const m = new Map(); for (const r of routes) for (const e of r.ev) { if (e.pass || e.out) continue; const k = `${Math.round(e.px / 8)}_${Math.round(e.pz / 8)}`; let s = m.get(k); if (!s) { s = { id: 'stop' + stops.length, name: e.name, x: e.px, z: e.pz, mode: r.mode, routes: [], serve: [], f: 0 }; const q = r.legs[e.leg].at(e.s, O()); s.y = q.y; s.f = q.f; s.heading = Math.atan2(q.dx, -q.dz); m.set(k, s); stops.push(s); } e.stop = s; if (!s.routes.includes(r.id)) { s.routes.push(r.id); s.serve.push([r, r.ev.indexOf(e)]); } } }
  const now = () => env.uniforms.uTime.value, tmp = {}, A = O(), B = O();

  // ---------------------------------------------------------------- models: one batch for solids, one for glass
  const geoms = new Map(), nullId = []; let solid, glass; const uniq = new Set(); for (const t of Object.values(TYPES)) t.parts.forEach(p => uniq.add(p));
  const pending = [...uniq].flatMap(p => [[p, 1], [p, 0]]); pending.sort((a, b) => (TYPES.flexity.parts.includes(b[0]) - TYPES.flexity.parts.includes(a[0])) || b[1] - a[1]);
  solid = new THREE.BatchedMesh(MAXI, 1500000, 2600000, M.solid); glass = new THREE.BatchedMesh(MAXI, 60000, 90000, M.glass);
  for (const m of [solid, glass]) { m.sortObjects = false; m.frustumCulled = false; m.matrixAutoUpdate = true; group.add(m); } solid.castShadow = true; solid.receiveShadow = true; glass.renderOrder = 3; glass.castShadow = false;
  const V4 = new THREE.Vector4(), Mx = new THREE.Matrix4(), PZ = new THREE.Vector3(), X = new THREE.Vector3(), Yv = new THREE.Vector3(), Zv = new THREE.Vector3(), org = new THREE.Vector3(); let nS = 0, nG = 0, capS = 0, capG = 0, stats = { verts: 0, idx: 0 };
  const makeGeo = ([p, lod]) => { const q = section(p, lod), sv = q.solid.attributes.position.count, si = q.solid.index.count; stats.verts += sv; stats.idx += si; const e = geoms.get(p) || {}; e[lod] = solid.addGeometry(q.solid); if (q.glass) e.g = glass.addGeometry(q.glass); geoms.set(p, e); };
  const put = (mesh, cap, k, geo, mx, col) => { if (k >= cap) { mesh.addInstance(geo); } else { mesh.setGeometryIdAt(k, geo); mesh.setVisibleAt(k, true); } mesh.setMatrixAt(k, mx); mesh.setColorAt(k, col); };

  // ---------------------------------------------------------------- ground height under a wheel
  // heavy rail and open-air subway: the network carries the height of the drawn track (tools/fix-rail-net.mjs), ballast = that + 0.16 m, rail head = ballast + 0.18 m. ballast(): the track bed near a point beside a track
  const ballast = (x, z, y) => { const D = services.get('structures'), d = D?.deckAt?.(x, z, y - 1) ?? null; return d != null && Math.abs(d - y) < 1.5 ? d : y + 0.16; };
  const HEAVY = new Set(['subway', 'go', 'up', 'via', 'freight']);
  const surf = (x, z, y, f, m) => { if (f === 2) return y; if (HEAVY.has(m)) return y + 0.16; const T = ctx.terrain.tiles.get(Math.floor(x / 1024) + '_' + Math.floor(z / 1024)); if (f === 1) { const d = services.get('structures')?.deckAt?.(x, z, y); return Number.isFinite(d) && Math.abs(d - y) < 3 ? d : y; } if (!T) return y; const g = services.get('ground')?.surfaceY?.(x, z), h = Number.isFinite(g) ? g : ctx.heightAt(x, z); if (h < y - 0.35) { const d = services.get('structures')?.deckAt?.(x, z, y); if (Number.isFinite(d) && Math.abs(d - y) < 0.6) return d; } return Math.abs(h - y) < 2.5 ? h : y; };      // the first metres of a bridge: the ground already falls away under the deck
  const rideH = { streetcar: 0.02, lrt: 0.02, bus: 0, subway: 0.18, go: 0.18, up: 0.18, via: 0.18, freight: 0.18 };

  // ---------------------------------------------------------------- driving a near vehicle
  const near = [], heads = [];
  const signal = (id, arm) => { const R = services.get('roads'), q = R?.signalState?.(id); return Array.isArray(q) ? q[arm] : 'g'; };
  const FWD = O();
  function drive(v, dt) {
    const r = v.route, L = r.legs[v.leg], E = r.ev, e = E[v.i]; if (v.dwell >= 0) { v.v = 0; v.dwell += dt; v.left -= dt; if (v.hold > 0) v.hold -= dt; if (v.left <= 0 && v.doors < 0.02) { v.dwell = -1; v.i = (v.i + 1) % E.length; const nx = E[v.i]; if (nx.leg !== v.leg) { v.leg = nx.leg; v.s = nx.s; v.dwell = 0; v.left = nx.d - nx.a; } else events.emit('transit:depart', v); } return; }
    let ds = e.s - v.s; if (L.closed && ds < -L.len / 2) ds += L.len; const b = 1.0; let vt = v.type.vmax || 12; const lim = (d, u = 0) => { const q = Math.sqrt(u * u + 2 * b * Math.max(0, d)); if (q < vt) vt = q; };
    lim(ds); const look = Math.min(80, v.v * v.v / (2 * b) + 14); let k = L.idx(v.s); const vc = L.vc; for (let g = 0; g < 40; g++) { const d = L.s[k] - v.s; if (d > look) break; if (d > -v.type.length * 0.55) lim(d, vc[k]); if (++k >= L.n) break; } for (let q = L.idx(Math.max(0, v.s - v.type.length)); q < L.n && L.s[q] < v.s; q++) if (vc[q] < vt) vt = vc[q];
    let red = false; for (const g of L.sig) { const d = g[0] - v.s; if (d < -1 || d > look + 10) continue; const st = signal(g[1], g[2]); if (st === 'r' || (st === 'y' && d > v.v * v.v / (2 * 2.2))) { lim(d - 0.5); red = true; } }
    if (ds > 3) { L.at(v.s + 2, FWD); const fx = FWD.dx, fz = FWD.dz; let gap = 1e9; const test = (x, z, rad) => { const ax = x - v.x, az = z - v.z, f = ax * fx + az * fz, l = Math.abs(ax * fz - az * fx); if (f > 1 && f < 45 && l < 1.9) gap = Math.min(gap, f - rad); };
      for (const w of near) if (w !== v && w.mode === v.mode) for (const q of w.sec) test(q.x, q.z, q.L / 2 + 0.5); v.scan = (v.scan || 0) - dt; if (v.scan <= 0) { v.scan = 0.3; L.at(v.s + 18, FWD); try { v.cars = services.get('roads')?.vehiclesNear?.(v.x + fx * 16, v.z + fz * 16, 20) || null; } catch { v.cars = null; } } let by = null; if (v.cars && !(v.push > 0)) for (const c of v.cars) { const p = c.position || c, g0 = gap; if (c.transit || Math.abs((c.y ?? v.y) - v.y) > 3) continue; test(p.x, p.z, (c.length || c.dims?.length || 4.6) / 2); if (gap < g0) by = c; }
      if (gap < 45) lim(gap - 2.5); v.stuck = gap < 5 && v.v < 0.3 && !red ? v.stuck + dt : Math.max(0, v.stuck - dt * 0.5);
      // somebody stands on the track: the car makes way (they wait for each other); only when that fails for longer than any red light does the vehicle go on, until it is past
      if (v.push > 0) v.push -= dt; else if (v.stuck > 6 && by) { services.get('roads')?.sim?.makeWay?.(by); if (v.stuck > 50) { v.push = 12; v.stuck = 0; } } }
    const acc = v.type.acc || 1; v.v += clamp(vt - v.v, -2.2 * dt, acc * dt); if (v.v < 0) v.v = 0; const step = Math.min(v.v * dt, Math.max(0, ds)); v.s += step; if (L.closed && v.s >= L.len) v.s -= L.len;
    if (ds - step < 0.35 && v.v < 1.2) { v.v = 0; v.dwell = 0; v.left = Math.max(6, e.d - e.a); events.emit('transit:stop', { vehicle: v, stop: e.stop, name: e.name, x: v.x, y: v.y, z: v.z }); }
  }
  function schedule(v, t) { const r = v.route; r.state(t + v.phase, tmp); const s0 = v.s; v.i = tmp.i; v.leg = tmp.leg; v.dwell = tmp.dwell; v.left = tmp.left || 0; v.s = tmp.s; return s0; }
  function locate(v) { const L = v.route.legs[v.leg]; L.at(v.s, A); v.x = A.x; v.z = A.z; v.y = A.y; v.f = A.f; v.heading = Math.atan2(A.dx, -A.dz); const e = v.dwell >= 0 ? v.route.ev[v.i] : null, h = e?.turn ? v.route.signs[v.route.ev[(v.i + 1) % v.route.ev.length].leg] : v.route.headsign(v.leg, v.s); if (h !== v.headsign) v.headsign = h; }
  const setNear = (v, on, t) => { v.near = on; if (on) { schedule(v, t); locate(v); v.v = 0; v.L = 0; const T = v.route; if (v.dwell < 0) v.v = 5; } else if (['streetcar', 'bus'].includes(v.mode)) { const r = v.route, tau = v.dwell >= 0 ? r.ev[v.i].a + Math.min(v.dwell, r.ev[v.i].d - r.ev[v.i].a) : r.tauAt(v.i, v.s); v.phase = tau - t; } };
  const heavy = (v) => v.mode === 'go' || v.mode === 'up' || v.mode === 'via';
  const dynamic = (v) => v.mode === 'streetcar' || v.mode === 'bus';

  // ---------------------------------------------------------------- poses
  const PT = createPortals(ctx, group, await Promise.resolve(ctx.loadJSON?.('data/transit/portals.json')).catch(() => null));
  function pose(v) { // section frames along the path (a train standing still keeps its frames; they are refreshed now and then because decks stream in)
    if (v.ps === v.s && v.pl === v.leg && v.sec.length && v.pt > now() && v.pt < now() + 1.6) return; v.ps = v.s; v.pl = v.leg; v.pt = now() + 1 + (v.n % 7) * 0.08;
    const T = v.type, L = v.route.legs[v.leg], flip = T.push && v.leg === 1, n = T.parts.length, up = rideH[v.mode] || 0; if (v.mode === 'streetcar') { tramFrames(T, L, v.s, (x, z, y, f) => (PT.floor(x, z) ?? surf(x, z, y, f, 'streetcar')) + up, v.sec, v.sway); return; } for (let k = 0; k < n; k++) { const pi = flip ? n - 1 - k : k, p = T.parts[pi], q = v.sec[k] || (v.sec[k] = { m: new THREE.Matrix4(), L: 0, x: 0, y: 0, z: 0, f: 0 }), o = flip ? T.length - T.off[pi] - p.L : T.off[k]; const rail = T.parts.length > 1 || v.mode !== 'bus'; const g = T.gap / 2, a = v.s - o + (k ? g : 0), b = v.s - o - p.L - (k < n - 1 ? g : 0);
      L.at(a, A); L.at(b, B); const ya = surf(A.x, A.z, A.y, A.f, v.mode) + up, yb = surf(B.x, B.z, B.y, B.f, v.mode) + up; Zv.set(B.x - A.x, yb - ya, B.z - A.z); if (Zv.lengthSq() < 0.01) Zv.set(-A.dx, 0, -A.dz); Zv.normalize(); if (v.sway) Zv.y += v.sway; X.set(0, 1, 0).cross(Zv).normalize(); Yv.copy(Zv).cross(X); const c = k === 0 && n > 1 ? p.L / 2 : k === n - 1 && n > 1 ? p.L / 2 + g : p.L / 2 + (k ? g : 0); q.x = A.x + Zv.x * c; q.y = ya + (yb - ya) * 0.5; q.z = A.z + Zv.z * c; q.L = p.L; q.f = A.f === 2 && B.f !== 2 ? B.f : A.f; q.p = p;      /* in the tunnel once all of it is in */  if (flip) { X.negate(); Zv.negate(); } q.m.makeBasis(X, Yv, Zv); q.X = q.X || new THREE.Vector3(); q.m.setPosition(q.x, q.y, q.z); } v.sec.length = n; }

  // ---------------------------------------------------------------- riding
  const ride = { v: null, k: 0, obj: new THREE.Object3D(), t: 0, said: -1 }; ride.obj.matrixAutoUpdate = false; group.add(ride.obj);
  const toast = (t, o) => services.get('ui')?.toast?.(t, o);
  const doorsOpen = (v) => v.dwell >= 0 && v.doors > 0.6;
  const boundsOf = (v, k) => { const p = v.type.parts[k], h = p.L / 2, e = 0.28; return [-0.42, (k === 0 ? -h + (p.front?.D || 0) + (p.front?.bulk || 0) + 0.35 : -h - e), 0.42, (k === v.type.parts.length - 1 ? h - (p.back?.D || 0) - (p.back?.bulk || 0) - 0.4 : h + e)]; };
  function board(id) {
    const v = typeof id === 'object' ? id : byId.get(id), P = services.get('player'); if (!v || v.mode === 'freight' || !P?.attach) return false; if (!v.near) { setNear(v, true, now()); near.push(v); } pose(v); const pos = P.position || camera.position; let k = 0, bd = 1e9; v.sec.forEach((q, i) => { const d = Math.hypot(q.x - pos.x, q.z - pos.z); if (!q.p.inner) return; if (d + (q.p.doors ? 0 : 30) < bd) { bd = d + (q.p.doors ? 0 : 30); k = i; } }); if (bd > 1e8) return false; ride.v = v; ride.k = k; ride.lastStop = v.i; ride.flip = v.type.push && v.leg === 1; syncRide(); const p = v.sec[k].p;
    const o = { object: ride.obj, seat: [0, p.floor, 0], yaw: v.mode === 'streetcar' || v.mode === 'bus' ? 60 : 30, name: heavy(v) ? ST.sign({ r: v.route, i: v.i, e: v.route.ev[v.i] }) : `${v.headsign || v.name}`, eye: 1.66, bounds: boundsOf(v, k), floorAt: () => v.sec[ride.k]?.p.floor ?? p.floor, canExit: () => doorsOpen(v), exitMessage: exitText(v), exit: () => exitSpot(v), door: (z, side) => doorOf(v, z, side), seats: () => { const p = v.sec[ride.k]?.p; return p?.seats?.filter(q => Math.abs(q[1] - p.floor) < 0.2) || []; }, holdDoors: (t) => { if (v.dwell >= 0) v.left = Math.max(v.left, t); }, onExit: () => alight(true) }; ride.o = o; const ok = P.attach(o); if (ok === false) { ride.v = null; return false; } v.hold = 0; if (v.dwell >= 0) v.left = Math.min(Math.max(v.left, 3), 8); events.emit('transit:board', v); announce(v, true); return true;
  }
  /** the stop being served or next, or null when the line leaves the map before it */
  const nextStop = (v) => { const E = v.route.ev; for (let k = 0; k < E.length; k++) { const e = E[(v.i + k) % E.length]; if (!e.pass) return e.out ? null : e; if (e.turn || k > 3) break; } return null; };
  const exitText = (v) => { const e = nextStop(v); return e ? `Next stop ${e.name}` : 'The line leaves the map here. Stay on and you get off at the last stop'; };
  const sides = (v) => { const e = v.route.ev[v.i], l = e?.lat ?? 1, flip = v.type.push && v.leg === 1; let r = dynamic(v) || l >= 0, k = !dynamic(v) && (l < 0 || (l === 0 && heavy(v))); return flip ? [k, r] : [r, k]; };          // which doors open, in the vehicle's own frame
  /** the open door nearest to z in the rider's car (on that side, +1 right, -1 left, if one is open there): [x of the doorway, z], in the car's own frame */
  const doorOf = (v, z = 0, side = 0) => { const q = v.sec[ride.k], D = q?.p.doors, [r, l] = sides(v); let b = null, bd = 1e9; if (D) for (const [on, L, s] of [[r, D.r, 1], [l, D.l, -1]]) if (on && L) for (const [a, e] of L) { const c = (a + e) / 2, d = Math.abs(c - z) + (side && side !== s ? 50 : 0); if (d < bd - 0.1) { bd = d; b = [s * halfW(q.p), c]; } } return b; };
  /** where the rider steps out: beside the door they stand at, on the platform; from an underground station at its street entrance */
  const exitSpot = (v) => {
    const q = v.sec[ride.k] || v.sec[0], ev = v.route.ev[v.i], [r, l] = sides(v), e = q.m.elements, R = services.get('player')?._?.ride, pz = doorOf(v, R?.p?.z || 0, Math.sign(R?.p?.x || 0))?.[1] ?? (R?.p ? clamp(R.p.z, -q.L / 2 + 1, q.L / 2 - 1) : 0);
    if (q.f === 2) { const d = ev && ST.doorFor('s:' + ev.name, v.x, v.z); if (d) { const s = ST.beside(d); return [s[0], d.y || ctx.heightAt(s[0], s[1]), s[1]]; } const st = ev?.stop || v; return [st.x, ctx.heightAt(st.x, st.z), st.z]; }
    const spot = (w) => [q.x + e[0] * w + e[8] * pz, q.y, q.z + e[2] * w + e[10] * pz]; if (dynamic(v) || v.mode === 'lrt') { const p = spot((r ? 1 : -1) * (halfW(q.p) + 1.2)); return p; }
    const S = (r && l ? (R?.p?.x < 0 ? [-1, 1] : [1, -1]) : r ? [1] : [-1]); for (const g of S) for (const d of [1.1, 1.6, 0.7]) { const p = spot(g * (halfW(q.p) + d)), F = ST.at(p[0], p[2]); if (F && Math.abs(F.y - q.y) < 3) return [p[0], F.y, p[2]]; }
    if (ev?.px) { const F = ST.at(ev.px, ev.pz, 4); if (F && Math.abs(F.y - q.y) < 3) return [ev.px, F.y, ev.pz]; } const p = spot(S[0] * (halfW(q.p) + 1.4)); return [p[0], q.y + 0.2, p[2]];
  };
  const halfW = (p) => p.prof[1][1];
  function alight(done) { const v = ride.v; if (!v) return false; if (!done) { const P = services.get('player'); if (!doorsOpen(v)) return false; P?.detach?.(); } if (ride.v) { events.emit('transit:alight', v); ride.v = null; under(false); } return true; }
  function syncRide() { const q = ride.v.sec[ride.k]; if (!q) return; ride.obj.matrix.copy(q.m); ride.obj.matrixWorld.copy(q.m); ride.obj.matrix.decompose(ride.obj.position, ride.obj.quaternion, ride.obj.scale); ride.obj.matrixWorldNeedsUpdate = true; }
  function walkThrough() { const R = services.get('player')?._?.ride, v = ride.v; if (!R || R.o?.object !== ride.obj) return; const n = v.type.parts.length, q = v.sec[ride.k], h = q.L / 2, step = ride.flip ? -1 : 1; let d = R.p.z < -h - 0.2 ? -step : R.p.z > h + 0.2 ? step : 0; const t = v.sec[ride.k + d]; if (d && t && t.p.inner) { const f = R.p.z < 0; ride.k += d; R.p.z = f ? t.L / 2 : -t.L / 2; ride.o.bounds = R.o.bounds = boundsFor(v); syncRide(); } }
  const boundsFor = (v) => { const pi = ride.flip ? v.type.parts.length - 1 - ride.k : ride.k; return boundsOf(v, pi); };
  function announce(v, first) { const e = nextStop(v); if (!e && v.route.ev[v.i]?.pass && !v.route.ev[v.i].name && v.route.legs[v.leg].runs.some(r => v.s < r[1] && r[1] >= v.route.legs[v.leg].len - 1)) return; const say = e ? `Next stop: ${e.name}` : 'This line continues beyond the map', t = `${first ? v.headsign + '. ' : ''}${say}`; signs.draw(0, say); toast(t, { ms: 4500 }); events.emit('transit:announce', { vehicle: v, text: t, name: e?.name || '', x: v.x, y: v.y + 2, z: v.z }); }
  function nearestBoard(x, z, r = 9, y = null) { let b = null, bd = r; for (const v of near) { if (v.mode === 'freight' || v === ride.v || v.v > 0.5) continue; if (!dynamic(v) && (v.dwell < 0 || v.route.ev[v.i].pass || v.route.ev[v.i].out)) continue; for (const q of v.sec) { if (q.f === 2 || (y != null && Math.abs(q.y - y) > 2.6) || !q.p.inner) continue; const ax = x - q.x, az = z - q.z, e = q.m.elements, f = Math.max(0, Math.abs(ax * e[8] + az * e[10]) - q.L / 2), l = Math.max(0, Math.abs(ax * e[0] + az * e[2]) - 1.3), d = Math.hypot(f, l); if (d < bd) { bd = d; b = v; } } } return b; }
  // one prompt for everything a passenger does: board, look up the next train, go up to the platforms, leave the station
  const ST = createStations(ctx, routes, group, { now, ballast: (x, z, y) => ballast(x, z, y), board: (v) => board(v) });
  const cand = { v: null, x: 0, y: 0, z: 0 }, label = () => { const I = ST.info; if (cand.v) return `Board ${heavy(cand.v) ? ST.sign({ r: cand.v.route, i: cand.v.i, e: cand.v.route.ev[cand.v.i] }) : cand.v.headsign || cand.v.name}`; if (I.d && I.n) return I.d.sub ? (I.n.s < 45 ? `Take ${I.text}` : `Next ${I.text}`) : `Go to the platforms (${I.text})`; if (I.plat) return !I.n ? 'Leave the station' : I.n.s < 25 ? I.text : `Leave the station (${I.text})`; return ''; };
  ctx.interact.add({ id: 'transit-board', radius: 4.6, get label() { return label(); }, pos: () => cand.v || ST.info.plat ? [cand.x, cand.y, cand.z] : ST.info.d ? [cand.x, cand.y + Math.max(0, ST.info.dist - 2) * 0.8, cand.z] : [1e9, 0, 1e9], onUse: () => { const I = ST.info; if (cand.v) return board(cand.v); if (I.d) return ST.enter(I.d); if (I.plat) { if (I.n && I.n.s < 25) toast(I.n.s < 1 ? 'Walk to any door to board' : 'Wait here, the doors open when it stops', { ms: 2500 }); else ST.leave(); } } });

  // ---------------------------------------------------------------- below ground: the city is not drawn
  const hid = new Map(); let below = false; const keep = (o) => o === group || o.isLight || o.isCamera || o.userData?.underground || o.name.startsWith('people');      // the rider's own body and the passengers are in the crowd batches
 
  function under(on) { if (on === below && !on) return; if (on !== below) { below = on; events.emit('underground', { on }); M.U.uUnder.value = +on; } if (on) { for (const o of ctx.scene.children) if (!keep(o) && o.visible) { hid.set(o, true); o.visible = false; } } else { for (const o of hid.keys()) o.visible = true; hid.clear(); } }
  const tube = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.ShaderMaterial({ side: THREE.BackSide, uniforms: { s: { value: 0 }, w: { value: 5 }, mist: { value: 0 }, mistC: env.uniforms.uHorizonColor }, vertexShader: 'varying vec3 p; void main(){ p=position*vec3(5.,5.6,300.); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'varying vec3 p; uniform float s,mist; uniform vec3 mistC; float h(vec2 q){return fract(sin(dot(q,vec2(12.9,78.2)))*43758.5);} void main(){ float z=p.z-s; vec3 c=vec3(.055,.052,.048); if(abs(p.x)>2.49){ c*=.8+.4*h(floor(vec2(z*2.,p.y*3.))); float r=smoothstep(.12,.0,abs(fract(z/3.)-.5)*3.); c*=1.-.5*r; float l=smoothstep(.35,.0,abs(fract(z/15.)-.5)*15.)*smoothstep(.12,.05,abs(p.y-.9)); float g=exp(-pow(abs(fract(z/15.)-.5)*15.,2.)*.12)*exp(-pow(p.y-.9,2.)*.5); c+=vec3(1.,.8,.55)*(l*3.+g*.10); float cb=smoothstep(.04,.02,abs(fract(p.y*4.)-.5)*.25)*step(-.8,p.y)*step(p.y,.4); c*=1.-.45*cb; } else if(p.y>2.79) c*=.5; else { float t=step(.72,abs(p.x))*step(abs(p.x),.79); c=mix(c*(.5+.5*step(.4,fract(z*1.6))),vec3(.16),t); } c*=exp(-abs(p.z)*.018)+.15; c=mix(c,mistC,mist); gl_FragColor=vec4(c,1.); #include <tonemapping_fragment>\n #include <colorspace_fragment>\n }'.replace('#include <tonemapping_fragment>', '\n#include <tonemapping_fragment>') })); tube.visible = false; tube.scale.set(5, 5.6, 300); tube.frustumCulled = false; group.add(tube);

  // ---------------------------------------------------------------- headlights of the closest vehicles
  const lamps = []; const lampOf = (i) => { const l = services.get('lighting'); if (!l?.addLight) return null; return lamps[i] ||= l.addLight({ x: 0, y: -50, z: 0, color: 0xfff2da, intensity: 0, range: 38, dir: [0, -0.1, -1], cone: 0.6 }); };

  const q8 = env.uniforms; let far = 0, first = true, scale = () => ctx.quality.viewScale || 1;
  for (const v of fleet) { schedule(v, now()); if (!v.route.legs[v.leg].out(v.s, v.type.length)) { setOut(v, false); locate(v); } }
  while (pending.length && TYPES.flexity.parts.includes(pending[0][0])) makeGeo(pending.shift());
  function place(t, dt) { // choose what is drawn
    const c = camera.position, ox = Math.round(c.x / 256) * 256, oz = Math.round(c.z / 256) * 256; org.set(ox, 0, oz); solid.position.copy(org); glass.position.copy(org); solid.updateMatrix(); glass.updateMatrix(); nS = nG = 0; const sc = scale(), dark = env.night > 0.25 || env.rain > 0.3; heads.length = 0;
    for (const v of near) { const own = v === ride.v, trainy = !dynamic(v) && v.mode !== 'lrt', R = (trainy ? 2600 : 1000) * sc, d0 = Math.hypot(v.x - c.x, v.z - c.z); if (d0 > R + v.type.length) continue; pose(v); const flip = v.type.push && v.leg === 1, sd = sides(v), dOpen = v.doors, bits = (dark || v.mode !== 'bus' ? 1 : 1) + (v.v < 0.4 || v.dec ? 2 : 0) + (v.mode === 'bus' && v.dwell >= 0 && v.left > 2 ? 8 : 0) + (v.mode === 'bus' && v.dwell >= 0 && v.left <= 2 ? 4 : 0); let row = -1;
      v.sec.forEach((q, k) => { if (q.f === 2 && !below && !own) return; if (!own && edgeDist(q.x, q.z) < -15) return; if (below && q.f !== 2 && !own) return; const d = Math.hypot(q.x - c.x, q.y - c.y, q.z - c.z); if (d > R || nS >= MAXI - 1) return; const g = geoms.get(q.p); if (!g || g[1] == null) return; const lod = d < 70 * Math.max(sc, 0.8) + q.L / 2 || own && Math.abs(k - ride.k) < 3 ? 0 : 1, id = g[lod] ?? g[1]; if (row < 0) row = d < 160 ? signs.row(v.headsign || v.name) : signs.map.get(v.headsign)?.r ?? 1; Mx.copy(q.m); Mx.elements[12] -= ox; Mx.elements[14] -= oz; const both = v.mode === 'subway' || v.mode === 'lrt'; V4.set(sd[0] ? dOpen : 0, sd[1] ? dOpen : 0, row, bits); put(solid, capS, nS++, id, Mx, V4); if (nS > capS) capS = nS; if (lod === 0 && g.g != null) { put(glass, capG, nG++, g.g, Mx, V4); if (nG > capG) capG = nG; } });
      if (dark && !below && d0 < 160 && v.sec[0]) heads.push([d0, v]); }
    for (let i = nS; i < capS; i++) solid.setVisibleAt(i, false); for (let i = nG; i < capG; i++) glass.setVisibleAt(i, false); solid.visible = nS > 0; glass.visible = nG > 0;
    heads.sort((a, b) => a[0] - b[0]); const NL = ctx.quality.localLights > 60 ? 5 : 3; for (let i = 0; i < NL; i++) { const h = heads[i]; if (!h && !lamps[i]) continue; const l = lampOf(i); if (!l) break; if (!h) { l.set?.({ x: 0, y: -50, z: 0, intensity: 0 }); continue; } const v = h[1], q = v.sec[0], e = q.m.elements, f = q.L / 2 + 0.2; l.set?.({ x: q.x - e[8] * f, y: q.y + 0.9, z: q.z - e[10] * f, dir: [-e[8], -0.12, -e[10]], intensity: 700 }); }
  }
  const api = {
    vehicles, stops, routes, byId, board, alight, get riding() { return ride.v; }, get near() { return near; }, get doorsOpen() { return !!ride.v && doorsOpen(ride.v); }, nearest: (x, z, r, y) => nearestBoard(x, z, r, y), boardNearest: (x, z) => { const v = nearestBoard(x, z, 10, services.get('player')?.position?.y ?? null); return v ? board(v) : false; },
    /** next arrivals at a stop: [{route, headsign, seconds}] */
    arrivals: (s) => { const t = now(), out = []; for (const [r, i] of s.serve) { const e = r.ev[i]; let best = 1e9; for (const v of r.vs) { const w = (((e.a - t - v.phase) % r.period) + r.period) % r.period; if (w < best) best = w; } out.push({ route: r.id, headsign: r.headsign(e.leg, e.s), seconds: Math.round(best) }); } return out.sort((a, b) => a.seconds - b.seconds); },
    /** transit vehicles near a point, for traffic: {x,z,heading,length,width,speed} per section */
    sectionsNear: (x, z, r, out = []) => { for (const v of near) if (dynamic(v) || v.mode === 'lrt') for (const q of v.sec) if (q.f !== 2 && Math.hypot(q.x - x, q.z - z) < r) { const e = q.m.elements; out.push({ x: q.x, y: q.y, z: q.z, heading: Math.atan2(-e[8], e[10]), length: q.L + 0.4, width: 2.55, speed: v.v, id: v.id, transit: true, stopped: v.dwell >= 0 }); } return out; },
    /** open side doors of a vehicle standing at a stop, for the people who use them: [{x, y (floor), z, nx, nz (outwards), w}] */
    doorsOf: (v) => { const out = [], [r, l] = sides(v); if (v.dwell < 0) return out; pose(v); for (const q of v.sec) { if (q.f === 2 || !q.p.doors) continue; const e = q.m.elements, hw = halfW(q.p); for (const [on, L, g] of [[r, q.p.doors.r, 1], [l, q.p.doors.l, -1]]) if (on && L) for (const [a, b] of L) { const c = (a + b) / 2; out.push({ x: q.x + e[0] * hw * g + e[8] * c, y: q.y + e[9] * c + q.p.floor, z: q.z + e[2] * hw * g + e[10] * c, nx: e[0] * g, nz: e[2] * g, w: b - a }); } } return out; },
    stations: ST, pose, underground: under, isUnderground: () => below, materials: M,
  };
  /** where to put someone who leaves the map: the nearest stop, street entrance of a station or (a: preferred route) stop of that line at least margin metres inside. {name, x, z} */
  api.stopNear = (x, z, margin = 0, route = null) => {
    let b = null, bd = 1e9; const test = (name, px, pz) => { if (edgeDist(px, pz) < margin) return; const d = Math.hypot(px - x, pz - z); if (d < bd) { bd = d; b = { name, x: px, z: pz }; } };
    if (route) for (const e of route.ev) { if (e.pass || e.out) continue; const d = ['streetcar', 'bus', 'lrt'].includes(route.mode) ? { x: e.px, z: e.pz } : ST.doorFor((route.mode === 'subway' ? 's:' : 'r:') + e.name, x, z); if (d) test(e.name, d.x, d.z); }
    if (!b) { for (const s of stops) if (s.f !== 2 && ['streetcar', 'bus', 'lrt'].includes(s.mode)) test(s.name, s.x, s.z); for (const d of ST.doors) test(d.name + ' station', d.x, d.z); } return b;
  };
  services.provide('transit', api);
  const mod = {
    busy: true,
    update(dt) {
      const t = now(), c = camera.position; if (pending.length) { const t0 = performance.now(); do makeGeo(pending.shift()); while (pending.length && performance.now() - t0 < 4); } mod.busy = pending.length > 0;
      // far fleet: a slice per frame
      const N = fleet.length, S = first ? N : Math.ceil(N / 24), sc = scale(); for (let k = 0; k < S; k++) { const v = fleet[far = (far + 1) % N]; if (!v.near) { schedule(v, t); if (v.route.legs[v.leg].out(v.s, v.type.length)) { setOut(v, true); continue; } setOut(v, false); locate(v); } const d = Math.hypot(v.x - c.x, v.z - c.z), R = v === ride.v ? 1e9 : (dynamic(v) ? 1000 : v.mode === 'lrt' ? 1200 : 2600) * sc + v.type.length, on = (v === ride.v || !v.route.legs[v.leg].out(v.s, v.type.length)) && d < (v.near ? R * 1.08 : R); if (on !== v.near) { setNear(v, on, t); if (on) near.push(v); else { near.splice(near.indexOf(v), 1); if (v.route.legs[v.leg].out(v.s, v.type.length)) setOut(v, true); } } } first = false;
      for (const v of near) { const own = v === ride.v; if (dynamic(v)) { const v0 = v.v; drive(v, dt); v.dec = v.v < v0 - 0.2 * dt; } else { const s0 = v.s, l0 = v.leg, d0 = v.dwell; if (own || heavy(v)) { schedule(v, t); if (d0 < 0 && v.dwell >= 0 && !v.route.ev[v.i].pass) { const e = v.route.ev[v.i]; events.emit('transit:stop', { vehicle: v, stop: e.stop, name: e.name, x: v.x, y: v.y, z: v.z }); } } else schedule(v, t); v.v = dt > 0 && v.leg === l0 ? Math.min(45, Math.abs(v.s - s0) / dt) : 0; }
        locate(v); const e = v.route.ev[v.i], want = v.dwell >= 0 && (v.dwell > 0.6 || e?.back) && (v.left > 2.4 || e?.turn) && !e?.pass && v.mode !== 'freight' ? 1 : 0, dO = v.doors; v.doors = clamp(v.doors + (want ? dt : -dt) / 1.5); if ((dO === 0 && v.doors > 0) || (dO === 1 && v.doors < 1)) events.emit('transit:doors', { vehicle: v, open: want === 1, x: v.x, y: v.y, z: v.z }); if (v.mode === 'streetcar' && dO > 0 && v.doors === 0) events.emit('transit:bell', { vehicle: v, x: v.x, y: v.y + 1, z: v.z }); }
      place(t, dt);
      if (ride.v) { const v = ride.v, P = services.get('player'); if (P && P.mode !== 'ride') alight(true); else { if (v.type.push) { const f = v.leg === 1; if (f !== ride.flip) { ride.flip = f; ride.k = v.type.parts.length - 1 - ride.k; } } walkThrough(); syncRide(); if (v.i !== ride.lastStop) { ride.lastStop = v.i; announce(v); ride.o.exitMessage = exitText(v); if (services.get('player')?._?.ride?.o) services.get('player')._.ride.o.exitMessage = ride.o.exitMessage; } const q = v.sec[ride.k], tun = q?.f === 2; under(tun); tube.visible = tun; if (tun) { tube.position.set(q.x, q.y + 2.5, q.z); tube.quaternion.copy(ride.obj.quaternion); tube.material.uniforms.s.value = v.s; tube.material.uniforms.mist.value = fade.value; } } }
      else if (tube.visible) tube.visible = false;
      const pp = services.get('player')?.position || c; cand.v = ride.v ? null : nearestBoard(pp.x, pp.z, 4.2, pp.y); cand.x = pp.x; cand.y = pp.y + 1; cand.z = pp.z; ST.update(dt, pp, !ride.v && services.get('player')?.mode === 'walk');
    },
  };
  return mod;
}
