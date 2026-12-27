#!/usr/bin/env node
/* Run after build_vegetation.py, build_furniture*.py, build_traffic.py, or when the streetcar tracks, the ground or the terrain changed:   node pipeline/clear_track_objects.mjs [--dry]
   Clears the way of streetcars, trains and cars in public/data/{vegetation,furniture} and among the parked cars (public/data/traffic/p*.bin). What the vehicles sweep comes from tools/tracks-lib.mjs.
   - trees: none in the streetcar right-of-way, on a road or in a vehicle's way; low branches over a track are cut back (smaller crown radius)
   - posts, shelters, boxes: moved aside, with their signals and wires, to the nearest free spot of sidewalk, median or platform; what finds none goes (hydro poles in alleys stay)
   - fences and walls: opened where a vehicle passes, shifted where they stand just too close
   - parked cars: none on a track or on a sidewalk
   Can be run again at any time: what is clear stays as it is. */
import fs from 'fs'; import os from 'os'; import path from 'path'; import { execFileSync } from 'child_process';
import * as T from '../tools/tracks-lib.mjs';
const dry = process.argv.includes('--dry'), C = T.CODE, log = (...a) => console.log(...a), DRIVE = new Set([C.ROAD, C.JUNCTION, C.CROSSWALK, C.TRACK, C.TIES, C.BIKE]), ROW = new Set([...DRIVE, C.TRACKROW]);
await T.landmarks(); const E = await T.envelope({ log }), R = await T.lanes(), count = {}, tick = (k) => { count[k] = (count[k] || 0) + 1; };
// building footprints, from the code that makes the walls (its own process: both use the global worker handler)
const tmp = path.join(os.tmpdir(), `walls-${process.pid}.json`); execFileSync(process.execPath, ['--input-type=module', '-e', `const W=await import(${JSON.stringify(path.join(T.ROOT, 'tools/walls-lib.mjs'))}),o=[];for(const [a,b] of W.tiles)for(const s of await W.addBuildings(a,b)||[])o.push([s.poly.map(p=>p.map(v=>+v.toFixed(2))),s.y0,s.y1,s.under?1:0]);(await import('fs')).writeFileSync(${JSON.stringify(tmp)},JSON.stringify(o));process.exit(0)`], { stdio: ['ignore', 'ignore', 'inherit'] });
const BG = new Map(); for (const b of JSON.parse(fs.readFileSync(tmp))) { if (b[3]) continue; const xs = b[0].map(p => p[0]), zs = b[0].map(p => p[1]); for (let i = Math.floor(Math.min(...xs) / 16); i <= Math.max(...xs) / 16; i++) for (let j = Math.floor(Math.min(...zs) / 16); j <= Math.max(...zs) / 16; j++) { const k = i * 65536 + j; let l = BG.get(k); if (!l) BG.set(k, l = []); l.push(b); } } fs.unlinkSync(tmp);
const built = (x, z, y) => { for (const b of BG.get(Math.floor(x / 16) * 65536 + Math.floor(z / 16)) || []) { if (y + 2 < b[1] || y > b[2]) continue; let c = false; const p = b[0]; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i][1] > z) !== (p[j][1] > z) && x < (p[j][0] - p[i][0]) * (z - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) c = !c; if (c) return true; } return false; };
const RING = [[0, 0]]; for (let r = .25; r <= 14; r += .25) { const n = Math.max(8, Math.round(r * 10)); for (let i = 0; i < n; i++) RING.push([Math.cos(i / n * 6.2832) * r, Math.sin(i / n * 6.2832) * r, r]); }
const save = (f, p) => { if (!dry) T.writePack(path.join(T.ROOT, 'public', f), p); };

for (const [tx, tz] of T.TILES) {
  const X = tx * T.TILE, Z = tz * T.TILE, key = tx + '_' + tz;
  // ---------------------------------------------------------------- trees
  { const f = `data/vegetation/${key}.bin`, p = T.pack(f); let ch = 0; if (p) { if (p.meta.s !== 4) throw new Error('grid ' + p.meta.s);
    const kill = (t, why) => { t.i >= 0 ? p.h[t.i] = 0 : p.fp[-t.i - 1] = 255; tick('tree taken out: ' + why); ch++; };
    for (let pass = 0; pass < 4; pass++) { let left = 0; for (const t of T.trees(p, tx, tz)) {
      const code = T.codeAt(t.x, t.z), [tr, all] = T.treeClear(E, t); if (code === C.TRACK || code === C.TRACKROW || code === C.TIES) { kill(t, 'streetcar right-of-way'); continue; }
      const car = R.d(t.x, t.z, t.y + .5, t.y + 2) - T.trunk(t); if (tr < 0 || car < 0 || DRIVE.has(code)) {
        let to = null; if (t.i >= 0 && tr > -1) { const ci = Math.floor(t.x / 32), cj = Math.floor(t.z / 32); for (const [a, b, r] of RING) { if (r > 2 || to) break; if (!r) continue; const u = Math.round((t.x + a - ci * 32) * 4 - .5), v = Math.round((t.z + b - cj * 32) * 4 - .5); if (u < 0 || v < 0 || u > 127 || v > 127) continue; const x = ci * 32 + (u + .5) / 4, z = cj * 32 + (v + .5) / 4, c = T.codeAt(x, z); if (ROW.has(c) || c === C.LANE || c === C.CURB || built(x, z, t.y)) continue; if (R.d(x, z, t.y + .5, t.y + 2) - T.trunk(t) < .15 || E.d(x, z, t.y, t.y + 4) - T.trunk(t) < .3) continue; to = [u, v]; } }
        if (to) { p.x[t.i] = to[0]; p.z[t.i] = to[1]; tick('tree moved off the ' + (tr < 0 ? 'track' : 'road')); ch++; left++; } else kill(t, tr < 0 ? 'on a track' : 'on a road'); continue; }
      if (all < 0) { if (t.i < 0) { kill(t, 'branches over a track'); continue; } let r = t.r - .5; while (r >= 1 && r > t.r * .4 && T.treeClear(E, t, r)[1] < .1) r -= .5; if (r < 1 || r <= t.r * .4) kill(t, 'branches over a track'); else { p.r[t.i] = Math.round(r * 2); tick('tree cut back'); left++; } ch++; } }
      if (!left) break; }
    if (ch) save(f, p); } }
  // ---------------------------------------------------------------- furniture
  { const f = `data/furniture/${key}.bin`, p = T.pack(f); let ch = 0; if (p) {
    const L = T.furniture(p, tx, tz), G = new Map(), lines = new Map(); for (const e of L) { if (e.seg) { const c = Math.min(T.itemClear(E, e), T.itemClear(R, e)); if (c < 0) { let l = lines.get(e.seg[0]); if (!l) lines.set(e.seg[0], l = []); l.push([...e.seg, c]); } continue; } let g = G.get(e.i); if (!g) G.set(e.i, g = []); g.push(e); }
    const gone = new Set(), STREET = new Set(['bike', 'ring_post', 'rack', 'bikeshare', 'patio', 'foodtruck', 'cone', 'barrel', 'road_sign', 'crane', 'tower', 'liftgate', 'playground', 'swings', 'goal_soccer', 'net_tennis', 'net_volley', 'picnic', 'hoop']);
    for (const [i, g] of G) { const name = T.TYPES[p.t[i]], x = X + p.x[i] / 64, z = Z + p.z[i] / 64, up = p.d[i] > 5, code = up ? -1 : T.codeAt(x, z), P0 = Math.min(...g.map(e => T.itemClear(E, e))), P1 = Math.min(...g.map(e => T.itemClear(R, e))), onRoad = !up && DRIVE.has(code) && !STREET.has(name); if (P0 >= 0 && P1 >= 0 && !onRoad) continue;
      if (P0 >= 0 && (name === 'crane' || name === 'tower')) { tick(name + ' near a lane, left'); continue; }
      const why = P0 < 0 ? 'track' : P1 < 0 ? 'car lane' : 'roadway', y = g[0].y, pole = /pole|lamp|pxo/.test(name), sig = g.some(e => e.name === 'pedhead' || e.name === 'sighead'), lim = P0 < 0 && (sig || name === 'tram_pole') ? (sig ? 14 : 9) : sig ? 5 : name === 'shelter' ? 4 : pole ? (code === C.LANE ? 1.2 : 3.5) : 2.5; let to = null, slim = 0;
      for (const thin of name === 'shelter' && !(p.v[i] & 2) ? [0, 1] : [0]) { const F = T.footprint(thin ? g.map(e => ({ ...e, v: e.v | 2 })) : g, x, z); for (const [a, b, r = 0] of RING) { if (r > lim) break; if (!r && !thin) continue; const nx = Math.round((x + a - X) * 64) / 64 + X, nz = Math.round((z + b - Z) * 64) / 64 + Z; if (nx < X || nz < Z || nx >= X + 1024 || nz >= Z + 1024) continue; const c = T.codeAt(nx, nz); if (!up && (DRIVE.has(c) || (c === C.LANE && code !== C.LANE) || (c === C.TRACKROW && !pole && name !== 'shelter' && code !== C.TRACKROW) || (name === 'shelter' && c !== code && ![C.PLATFORM, C.SIDEWALK, C.MEDIAN].includes(c)) || built(nx, nz, y))) continue; const dy = T.heightAt(nx, nz) - T.heightAt(x, z); /* it will stand on the ground of the new place */ if (T.footClear(E, F, nx, nz, .03, dy) < .03 || T.footClear(R, F, nx, nz, .03, dy) < .03) continue; to = [nx, nz]; slim = thin; break; } if (to) break; }
      if (to) { ch++; tick(`${name} moved (${why})`); const dx = to[0] - x, dz = to[1] - z; p.x[i] = Math.round((to[0] - X) * 64); p.z[i] = Math.round((to[1] - Z) * 64); if (slim) p.v[i] |= 2; for (let w = 0; w < p.w.length; w += 3) if (Math.hypot(p.w[w] / 16 - (x - X), p.w[w + 2] / 16 - (z - Z)) < .7) { p.w[w] += Math.round(dx * 16); p.w[w + 2] += Math.round(dz * 16); } }
      else if (P0 >= 0 && (P1 >= 0 || pole || sig)) tick(`${name} left (${why})`); else if (P0 < 0 && sig) tick(`${name} LEFT IN A TRACK ${Math.round(x)} ${Math.round(z)}`); else { gone.add(i); ch++; tick(`${name} taken out (${why})`); } }
    if (gone.size) drop(p, gone);
    if (lines.size) { ch++; fences(p, lines, X, Z); } if (ch) save(f, p); } }
  // ---------------------------------------------------------------- parked cars
  { const f = `data/traffic/p${key}.bin`, p = T.pack(f); if (p?.x) { const { parkedCars } = await import('../src/modules/traffic/parked.js'); let ch = 0; for (const c of parkedCars({ exclusions: T.exclusions, heightAt: T.heightAt }, { tx, tz, parked: p, gone: R.net.gone?.get(key) })) { const why = T.carClear(E, c) < 0 ? 'on a track' : T.onWalk(c) >= 3 ? 'on a sidewalk' : ''; if (why) for (let i = 0; i < p.x.length; i++) if (Math.abs(X + p.x[i] / 64 - c.x) < .001 && Math.abs(Z + p.z[i] / 64 - c.z) < .001) { p.x[i] = p.z[i] = 0; ch++; tick('parked car taken out: ' + why); } } if (ch) save(f, p); } }
}
log(Object.entries(count).sort().map(e => e.join(': ')).join('\n')); process.exit(0);

/** removes items; everything that points at items by number follows */
function drop(p, gone) {
  const n = p.t.length, map = new Int32Array(n).fill(-1); let m = 0; for (let i = 0; i < n; i++) if (!gone.has(i)) map[i] = m++; const to = (i) => i >= n ? i - n + m : map[i], F = (a, w, ok) => { const o = []; for (let i = 0; i < a.length / w; i++) if (ok(i)) for (let j = 0; j < w; j++) o.push(a[i * w + j]); return a.constructor.from(o); };
  const keep = (i) => map[i] >= 0; for (const k of ['t', 'v', 'x', 'z', 'r', 's', 'd']) p[k] = F(p[k], 1, keep);
  const wok = Array.from(p.wa, (a, i) => to(a) >= 0 && to(p.wb[i]) >= 0); p.wa = F(p.wa, 1, i => wok[i]).map(to); p.wb = F(p.wb, 1, i => wok[i]).map(to); const pok = Array.from(p.pi, a => to(a) >= 0); p.pd = F(p.pd, 3, i => pok[i]); p.pi = F(p.pi, 1, i => pok[i]).map(to);
  const hok = Array.from(p.hp, a => to(a) >= 0); let q = 0; p.sn = p.sn.map(c => { let k = 0; for (let j = 0; j < c; j++, q++) k += hok[q]; return k; }); for (const k of ['hk', 'ha', 'hy', 'hr', 'hl']) p[k] = F(p[k], 1, i => hok[i]); p.hp = F(p.hp, 1, i => hok[i]).map(to); if ('n' in p.meta) p.meta.n = m;
}
/** bad: line -> [[line, segment, panel, panels of the segment, clearance]]. Panels that stand less than .8 m too close are pushed aside, the others make an opening */
function fences(p, bad, X, Z) {
  const K = [], H = [], N = [], P = [], put = (i, q) => { if (q.length < 2) return; for (let a = 0; a < q.length - 1; a += 250) { const s = q.slice(a, a + 251); K.push(p.lk[i]); H.push(p.lh[i]); N.push(s.length); for (const [x, z] of s) P.push(Math.round(x * 16), Math.round(z * 16)); } }; let o = 0;
  const clear = (a, b) => { let m = 9; const l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(l / .3)), y = T.heightAt(X + (a[0] + b[0]) / 2, Z + (a[1] + b[1]) / 2) + .6; for (let i = 0; i <= n; i++) { const x = X + a[0] + (b[0] - a[0]) * i / n, z = Z + a[1] + (b[1] - a[1]) * i / n; m = Math.min(m, E.d(x, z, y, y + .6), R.d(x, z, y, y + .6)); } return m - .45; };
  const push = (a) => { let [x, z] = a; const y = T.heightAt(X + x, Z + z) + .6, d = (u, v) => Math.min(E.d(X + u, Z + v, y, y + .6), R.d(X + u, Z + v, y, y + .6)); for (let k = 0; k < 30 && d(x, z) < .6; k++) { const gx = d(x + .05, z) - d(x - .05, z), gz = d(x, z + .05) - d(x, z - .05), l = Math.hypot(gx, gz); if (l < 1e-6) break; x += gx / l * .06; z += gz / l * .06; } return Math.hypot(x - a[0], z - a[1]) < 1.6 ? [x, z] : a; };
  for (let i = 0; i < p.lk.length; o += p.ln[i++]) { const q = []; for (let j = 0; j < p.ln[i]; j++) q.push([p.lp[(o + j) * 2] / 16, p.lp[(o + j) * 2 + 1] / 16]); const B = bad.get(i); if (!B) { put(i, q); continue; }
    const by = new Map(B.map(b => [b[1] + ':' + b[2], b[4]])); let run = [q[0]]; for (let j = 0; j < q.length - 1; j++) { const a = q[j], b = q[j + 1], c = B.find(e => e[1] === j)?.[3] || 1; if (!B.some(e => e[1] === j)) { run.push(b); continue; } const at = (f) => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
      for (let u = 0; u < c; u++) { const s = at(u / c), e = at((u + 1) / c), v = by.get(j + ':' + u); if (v === undefined) { run.push(e); continue; } const s2 = push(run.at(-1) || s), e2 = push(e); if (v > -.8 && clear(s2, e2) > 0) { if (run.length) run[run.length - 1] = s2; else run.push(s2); run.push(e2); tick('fence panel shifted'); } else { put(i, run); run = [e]; tick('fence panel taken out'); } } }
    put(i, run); }
  p.lk = Uint8Array.from(K); p.lh = Uint8Array.from(H); p.ln = p.ln.constructor.from(N); p.lp = Int16Array.from(P);
}
