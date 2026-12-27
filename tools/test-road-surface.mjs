/* Walks every street, ramp, bridge, lane, cycle track and sidewalk of the map in 0.5 m steps over the surfaces that are really drawn and over the heights the player and the cars get.
     node tools/test-road-surface.mjs [verbose]      exit code 1 on unexplained steps, dips, holes, or when drawn and walked heights part
   Steps: more than 10 cm within half a metre (24 cm where a curb or an apron begins). Holes: nothing drawn. Dips: the street leaves the straight line between two points 24 m apart by more than 35 cm and turns back.
   REAL: places that really are that way, with the reason. road-surface-open.json: faults still to be repaired, so that the test catches new ones. */
import fs from 'fs'; import { world } from './traffic-world.mjs';
const V = process.argv.includes('verbose'), t0 = performance.now(), TILE = 1024, HOLES = JSON.parse(fs.readFileSync(new URL('../public/data/structures/trenches.json', import.meta.url), 'utf8'));
const W = await world({ excl: (tx, tz) => HOLES.filter(p => p.some(q => q[0] > tx * TILE - 60 && q[0] < tx * TILE + TILE + 60 && q[1] > tz * TILE - 60 && q[1] < tz * TILE + TILE + 60)) }); for (let x = -2; x <= 2; x++) for (let z = -4; z <= 0; z++) await W.tile(x, z);
const S = await W.surface(), G = W.ctx.services.get('ground'), D = W.decks, H = (x, z) => W.ctx.heightAt(x, z);
/** places that really are that way: [kind, x, z, radius, why] */
const REAL = [['steep', 2662, -3472, 60, 'Ingham and Hampton Avenue climb about 15 % out of the valley'], ['steep', 1440, -3190, 90, 'ramps up from the Don valley (Bayview Avenue)'], ['steep', 1825, -3160, 60, 'ramps up from the Don valley'], ['steep', -1987, -3913, 40, 'Walmer Road climbs the old lake shore'],
  ['steep', 2100, -2620, 70, 'path down into Riverdale Park'], ['steep', 2736, -3405, 40, 'lane on the valley slope']];
/** faults that are known and still open: tools/road-surface-open.json, [kind, x, z, size]. The test fails on every other place, and on one of these when it gets worse. Write it anew with "record" only after things got better. */
const OPENF = new URL('./road-surface-open.json', import.meta.url), OPEN = process.argv.includes('record') || process.argv.includes('all') || !fs.existsSync(OPENF) ? [] : JSON.parse(fs.readFileSync(OPENF, 'utf8'));
const inMap /* the last metres lie behind the mist, where nobody gets (core/edge.js) */ = (x, z) => x > -1990 && x < 3010 && z > -4040 && z < 970, SOFT = new Set([13, 14, 18, 19, 20, 21, 22, 23, 28]), LOW = new Set([1, 2, 24, 25, 26]), RAISED = new Set([8, 10, 11, 12, 27, 29, 36, 9, 38]), inHole = (x, z) => HOLES.some(p => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i][1] > z) !== (p[j][1] > z) && x < (p[j][0] - p[i][0]) * (z - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) c = !c; return c; });
const F = { step: [], steep: [], dip: [], hole: [], apart: [] }, put = (k, v, x, z, name) => F[k].push([v, x, z, name]); let metres = 0;
/** what a walker or a car stands on: the highest of ground and decks not more than 45 cm above the last height */
const foot = (x, z, y) => { const d = D.deckAt(x, z, y + .1), g = G.surfaceY(x, z); let b = -1e9; if (d !== null && d <= y + .45) b = d; if (g <= y + .45 && g > b) b = g; return b > -1e8 ? b : g; };
function walk(pts, name, offs, o = {}) {        // pts [x, z, y | NaN]...; offs = metres right of the line
  for (const [off, kind] of offs) {
    const tag = kind === 'walk' ? ' walk' : off ? ' edge' : ' lane'; let Y = null, C = -1, hPrev = 0, hist = [], since = 0; for (let i = 1; i < pts.length; i++) {
      const [ax, az, ay] = pts[i - 1], [bx, bz, by] = pts[i], L = Math.hypot(bx - ax, bz - az); if (L < .01) continue; const ux = (bx - ax) / L, uz = (bz - az) / L; let s = since; for (; s < L; s += .5) {
        const x = ax + ux * s - uz * off, z = az + uz * s + ux * off, ref = Number.isFinite(ay) ? ay + (by - ay) * s / L : NaN; if (!inMap(x, z)) { Y = null; hist = []; continue; } metres += .5;
        if (off) { const X = ax + ux * s, Z = az + uz * s, q = D.deckAt(X, Z, (Number.isFinite(ref) ? ref : H(X, Z)) + .1); if (q !== null && q > G.surfaceY(X, Z) + .3) { Y = null; hist = []; continue; } }      // beside the lane of a bridge there may be no deck
        const c = G.codeAt(x, z); if ((kind === 'walk' && c !== 8) || (off && SOFT.has(c))) { Y = null; hist = []; continue; }      // the line 2 m beside the road only counts where it is sidewalk, the edge lines of the simplified network only where pavement is drawn (not on the grass bank of an expressway)
        if (Y === null) Y = Number.isFinite(ref) && o.bridge ? ref : H(x, z) + .1; const y = o.car ? S.exact(x, z, Number.isFinite(ref) ? ref : Y, o.bridge) : foot(x, z, Y); let best = 1e9, any = false; const dr = W.drawn(x, z); if (dr.some(a => a[1] === 'ground' && Math.abs(a[0] - y) < .01 && dr.some(b => b[1] === 'ground' && Math.abs(a[0] - b[0] - .13) < .03))) continue;      // the precast curb of a cycle track
        for (const [d] of dr) { any = true; best = Math.min(best, Math.abs(d - y)); }
        if (best > .03) for (const [a, b] of [[.03, 0], [-.03, 0], [0, .03], [0, -.03]]) for (const [d] of W.drawn(x + a, z + b)) best = Math.min(best, Math.abs(d - y));      // exactly on the edge of a curb either height is right
        if (!any) { if (!off || !inHole(x, z)) put('hole', 1, x, z, name + (off ? '' : ' centre of a lane')); }      // the mouth of a streetcar tunnel may cut the edge line of the simplified network, never a lane
        else if (best > .03) put('apart', best, x, z, name + tag);
        if (hist.length) { const dy = Math.abs(y - Y), curb = RAISED.has(c) !== RAISED.has(C) || (kind === 'walk' && c !== C); const h = H(x, z), dh = Math.abs(h - hPrev);
          // beside the lanes a line may run over a curb or the flank of a dropped one: that explains the 15 cm the curb stands over the road, never a step of the ground itself
          const kerb = off !== 0 && !(LOW.has(c) && LOW.has(C)) && dh <= .10 && Math.max(y - h, Y - hPrev) < .19 && Math.min(y - h, Y - hPrev) > -.06; if (dy > (curb ? .24 : kerb ? .20 : .10)) put('step', dy, x, z, name + ' ' + C + '>' + c + tag); }
        hPrev = H(x, z); hist.push([y, x, z, c]); if (hist.length > 49) hist.shift(); if (hist.length === 49 && kind !== 'walk') { const a = hist[0][0], m = hist[24], e = m[0] - (a + y) / 2, q = Math.abs(hist[12][0] - (a + y) / 2 - e / 2); if (Math.abs(e) > .35) put('dip', Math.abs(e), m[1], m[2], name + tag); const g8 = Math.abs(hist[48][0] - hist[32][0]) / 8; if (g8 > .1) put('steep', g8, x, z, name + tag); void q; } Y = y; C = c;
      } since = s - L;
    } since = 0;
  }
}
const pts = (p) => { const o = []; for (let i = 0; i < p.length; i += 3) o.push([p[i], p[i + 1], p[i + 2]]); return o; };
for (const T of W.net.tiles.values()) for (const e of T.edges) {
  const b = !!(e.fl & 1), w = e.hw, name = (e.name || 'way ' + e.gid) + (b ? ' (bridge)' : ''); if (e.fl & 2) continue;      // tunnels have no surface to look at
  for (const d of [0, 1]) for (let i = 0; i < (d ? e.lb : e.lf); i++) walk(pts(W.net.lane(e, d, i).p), name, [[0, 'road']], { bridge: b, car: true });
  if (!b) walk(pts(e.p), name, [[0, 'road'], [w - .8, 'road'], [.8 - w, 'road'], ...(e.cls < 2 || e.cls === 8 ? [] : [[w + 2, 'walk'], [-w - 2, 'walk']])], { car: true });
}
const LIM = { step: 0, hole: 0, dip: 0, steep: 0, apart: 0 }; let bad = 0; const rec = []; console.log(`walked ${(metres / 1000).toFixed(0)} km in ${((performance.now() - t0) / 1000).toFixed(0)} s`);
for (const k in F) { const L = F[k].sort((a, b) => b[0] - a[0]), seen = []; for (const q of L) if (!seen.some(s => { if (Math.hypot(s[1] - q[1], s[2] - q[2]) < 25) { s[4]++; return true; } return false; })) seen.push([...q, 1]); const all = seen.filter(q => !REAL.some(r => r[0] === k && Math.hypot(r[1] - q[1], r[2] - q[2]) < r[3])), un = all.filter(q => !OPEN.some(r => r[0] === k && Math.hypot(r[1] - q[1], r[2] - q[2]) < 30 && q[0] < r[3] * 1.15 + .03)); if (un.length > LIM[k]) bad = 1; rec.push(...all.map(q => [k, Math.round(q[1]), Math.round(q[2]), +q[0].toFixed(2)]));
  console.log(`${k.padEnd(6)} samples ${L.length}  places ${seen.length}  known and open ${all.length - un.length}  unexplained ${un.length}`); for (const q of un.slice(0, process.argv.includes('all') ? 2000 : V ? 60 : 8)) console.log(`    ${q[0].toFixed(2)}  ${q[1].toFixed(0)},${q[2].toFixed(0)}  ${q[3]}  x${q[4]}`); }
if (process.argv.includes('record')) { fs.writeFileSync(OPENF, JSON.stringify(rec)); console.log('recorded', rec.length); }
process.exitCode = bad;
