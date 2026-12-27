#!/usr/bin/env node
/* Nothing may stand in the way of a streetcar or a train: trees, street furniture, landmarks, their colliders and parked cars against the space swept by every vehicle on every track.
   node tools/test-tracks-clear.mjs      no browser, under a minute. Exit code 1 when anything is in it. After a data rebuild: node pipeline/clear_track_objects.mjs, then this. */
import * as T from './tracks-lib.mjs'; import { fork } from 'node:child_process';
// two halves at once: the landmarks in a child process
const HALF = process.argv[2] === '--landmarks', other = HALF ? null : new Promise((ok, no) => { let got; const c = fork(process.argv[1], ['--landmarks']); c.on('message', m => got = m); c.on('exit', (e) => got ? ok(got) : no(new Error('the landmark half stopped with ' + e))); });
const t0 = Date.now(), bad = new Map(), hit = (what, x, z, d) => { let b = bad.get(what); if (!b) bad.set(what, b = []); b.push([d, x, z]); };
await T.landmarks(); const E = await T.envelope({});
// the Railway Museum: standing exhibits on dead-end tracks that end inside the roundhouse. No vehicle of the timetable goes there
const IN = (x, z) => Math.hypot(x - 75, z - 190) < 150; for (const l of E.g.values()) for (const b of l) if (IN(b.cx, b.cz) && b.src !== 'track bed') throw new Error('a line of the timetable (' + b.src + ') runs through the museum yard: check it');
const museum = IN;
const ROW = new Set([T.CODE.TRACK, T.CODE.TRACKROW, T.CODE.TIES]), ROAD = new Set([T.CODE.ROAD, T.CODE.JUNCTION, T.CODE.CROSSWALK, T.CODE.TRACK, T.CODE.TIES]);
// the edges of a collider every 40 cm (a vehicle cannot be inside one without crossing its edge)
const solid = (s) => { let m = 99; const P = s.poly; for (let i = 0; i < P.length; i++) { const q = P[(i + 1) % P.length], k = Math.max(1, Math.ceil(Math.hypot(q[0] - P[i][0], q[1] - P[i][1]) / .4)); for (let j = 0; j < k; j++) { const d = E.d(P[i][0] + (q[0] - P[i][0]) * j / k, P[i][1] + (q[1] - P[i][1]) * j / k, s.y0, s.y1); if (d < m) { m = d; solid.x = P[i][0] + (q[0] - P[i][0]) * j / k; solid.z = P[i][1] + (q[1] - P[i][1]) * j / k; } } } return m; };
const n = [0, 0, 0, 0, 0];
if (!HALF) for (const [tx, tz] of T.TILES) {
  const v = T.pack(`data/vegetation/${tx}_${tz}.bin`); if (v) for (const t of T.trees(v, tx, tz)) { n[0]++; const [a, b] = T.treeClear(E, t); if (a < 0) hit('tree trunk in a track', t.x, t.z, a); else if (b < 0) hit('branches over a track', t.x, t.z, b); const c = T.codeAt(t.x, t.z); if (ROW.has(c)) hit('tree in a streetcar right-of-way', t.x, t.z, 0); else if (ROAD.has(c)) hit('tree on a road', t.x, t.z, 0); }
  const p = T.pack(`data/furniture/${tx}_${tz}.bin`); if (p) for (const it of T.furniture(p, tx, tz)) { n[1]++; const d = T.itemClear(E, it); if (d < 0) hit('furniture: ' + it.what, it.x, it.z, d); }
}
if (!HALF) for (const c of await T.parked((await T.lanes()).net)) { n[2]++; const d = T.carClear(E, c); if (d < 0) hit('parked car in a track', c.x, c.z, d); if (T.onWalk(c) >= 3) hit('parked car on a sidewalk', c.x, c.z, 0); }
if (HALF) { const r = await T.landmarkTriangles((d, ...a) => { a.pop(); n[3]++; const c = T.triClear(E, ...a); if (c < 0 && !museum(E.at[0], E.at[2])) hit('landmark ' + d.id, E.at[0], E.at[2], c); });
for (const s of r.solids) { const d = solid(s); if (d < 0 && !museum(solid.x, solid.z)) hit('collider of ' + (s.of || s.key || 'a landmark'), solid.x, solid.z, d); }
for (const f of r.failed) hit('landmark not built: ' + f.slice(0, 60), 0, 0, 0);
  n[4] = r.solids.length; await new Promise(ok => process.send({ bad: [...bad], n }, ok)); process.exit(0); }
const o = await other; for (const [k, l] of o.bad) bad.set(k, l); n[3] = o.n[3]; n[4] = o.n[4];
console.log(`${E.n} track sections; ${n[0]} trees, ${n[1]} pieces of furniture, ${n[2]} parked cars, ${n[3]} landmark triangles, ${n[4]} colliders in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
let all = 0; for (const [k, l] of [...bad].sort((a, b) => b[1].length - a[1].length)) { all += l.length; l.sort((a, b) => a[0] - b[0]); console.log(`  ${k}: ${l.length}, e.g. ${l.slice(0, 4).map(([d, x, z]) => `(${x.toFixed(0)}, ${z.toFixed(0)}) ${d.toFixed(2)} m`).join('  ')}`); }
console.log(all ? all + ' FAILED' : 'ok: every track is clear'); process.exit(all ? 1 : 0);
