/* Street life without pictures: people get off and on a streetcar, go into shops and come out, wait at stops and on a platform; nobody stands in a wall, the numbers stay stable.
   node tools/test-people-life.mjs [url] [part of a scene name]    exit code 1 when something fails. SEC=300 simulated seconds for the long scene; V=1 more detail */
import { createRequire } from 'module'; const { chromium } = createRequire(import.meta.url)('playwright');
const url = process.argv[2] || 'http://127.0.0.1:5173/', only = new RegExp(process.argv[3] || '.'), SEC = +(process.env.SEC || 300);
const SCENES = [
  // name, x, z, simulated seconds, what must have happened at least
  ['king-spadina streetcar stops', -700, -330, SEC, { on: 3, off: 3, in: 6, out: 6 }],
  ['spadina-dundas', -985, -1330, 100, { in: 2, out: 2 }],
  ['union platforms', 560, -262, 120, { on: 4, off: 2 }, 8],
];
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), p = await b.newPage({ viewport: { width: 320, height: 200 } }); let bad = 0; p.on('pageerror', e => { console.log('ERR', e.stack?.slice(0, 700)); bad++; }); p.on('console', m => { if (m.type() === 'error') { console.log('[console]', m.text().slice(0, 500)); if (!/Failed to load/.test(m.text())) bad++; } });
await p.addInitScript(() => { let v; Object.defineProperty(window, '__sim', { configurable: true, get: () => v, set(e) { v = e; Object.defineProperty(e, 'render', { get: () => () => { }, set() { } }); } }); });
await p.goto(`${url}?area=downtown&traffic=1&npcs=1&q=medium&auto=0&nointro=1&time=16.5&month=6&only=ground,culling,people,traffic,transit,storefronts,shops,buildings,structures,landmarks&cam=-700,%2B2,-330,0,0`, { waitUntil: 'commit' }); await p.waitForFunction(() => window.__sim?.loaded, null, { timeout: 60000 });
const say = (ok, t) => { console.log((ok ? '  ok   ' : '  FAIL ') + t); if (!ok) bad++; };
for (const [name, x, z, sec, need, up = 2] of SCENES) {
  if (!only.test(name)) continue; const t0 = Date.now();
  const R = await p.evaluate(async ([x, z, sec, up]) => {
    const e = window.__sim, nap = (ms = 0) => new Promise(r => setTimeout(r, ms)); e.paused = true; e.setCam(x, '+' + up, z, 0, 0); for (let i = 0, q = 0, t = performance.now(); q < 5 && performance.now() - t < 14000; i++) { e.step(1 / 60); await nap(50); q = e.idle && !e.ctx.tiles.busy ? q + 1 : 0; }
    const S = e.ctx.services.get('people').sim, L = S.life, st = L.stats, s0 = { ...st }, T = e.ctx.services.get('transit'), M = e.modules.get('people'), n = [], wall = [], veh = [], jump = [], edge = [], items = {}; let cpu = 0, k = 0, worst = 0, maxGo = 0, stops = 0; const was = new Map(), u0 = M.update; M.update = function (dt) { const t = performance.now(); u0.call(M, dt); const d = performance.now() - t; cpu += d; k++; worst = Math.max(worst, d); };
    e.ctx.events.on('transit:doors', (q) => { if (q.open && L.T.some(t => t.v === q.vehicle)) stops++; }); const inWall = new Map();
    for (let i = 0; i < sec * 30; i++) {
      e.step(1 / 30); if (i % 60 === 0) await nap(); if (i % 10) continue; const l = S.list; if (i % 300 === 0) n.push(l.length); let go = 0;
      for (const a of l) { if (a.st === 'go') go++; if (a.ghost || a.car || a.door) { was.delete(a); continue; }
        const w = was.get(a); if (w && Math.hypot(a.x - w[0], a.z - w[1]) > 2.2) jump.push([a.st, a.then, Math.hypot(a.x - w[0], a.z - w[1]).toFixed(1)]); was.set(a, [a.x, a.z]); if (a.dist > 80 || a.e?.deck) continue;
        if (S.solid(a.x, a.z, a.y)) { const c = (inWall.get(a) || 0) + 1; inWall.set(a, c); if (c === 4) wall.push(`${a.lead ? 'pal ' : ''}${a.st}/${a.then || '-'} ${a.x.toFixed(1)},${a.z.toFixed(1)}`); } else inWall.delete(a);
        for (const v of T.vehicles) { if (!v.near || Math.abs(v.x - a.x) > 40 || Math.abs(v.z - a.z) > 40) continue; for (const s of v.sec) { if (Math.abs(s.y - a.y) > 2.5) continue; const m = s.m.elements, dx = a.x - s.x, dz = a.z - s.z, f = Math.abs(dx * m[8] + dz * m[10]), r = Math.abs(dx * m[0] + dz * m[2]); if (f < s.L / 2 - .1 && r < (s.p?.prof[1][1] || 1.27) - .15) veh.push(`${a.st}/${a.then || '-'} ${v.mode} v${v.v.toFixed(1)}`); } }
        if (a.plat && !L.on(a)) edge.push(`${a.st}/${a.then}`); } maxGo = Math.max(maxGo, go);
    }
    M.update = u0; const by = {}; for (const a of S.list) { by[a.st] = (by[a.st] || 0) + 1; for (const h of Object.values(a.kit || {})) items[h] = (items[h] || 0) + 1; } const uniq = (a) => [a.length, Object.entries(a.reduce((o, q) => (o[q] = (o[q] || 0) + 1, o), {})).sort((p, q) => q[1] - p[1]).slice(0, 5).map(q => q.join(' x')).join('; ')];
    return { did: Object.fromEntries(Object.keys(st).map(q => [q, st[q] - (s0[q] || 0)])), n, by, items, cpu: +(cpu / k).toFixed(3), worst: +worst.toFixed(1), wall: uniq(wall), veh: uniq(veh), jump: uniq(jump.map(String)), edge: uniq(edge), maxGo, stops, shops: L.shops.filter(d => d.ok).length };
  }, [x, z, sec, up]);
  console.log(`${name}: ${sec} s simulated in ${((Date.now() - t0) / 1000).toFixed(0)} s; ${R.stops} vehicles opened their doors, ${R.shops} shops with a usable door`); if (process.env.V) console.log(JSON.stringify(R));
  for (const [q, m] of Object.entries(need)) say(R.did[q] >= m, `${{ on: 'boarded', off: 'got off', in: 'went into a shop', out: 'came out of a shop' }[q]}: ${R.did[q]} (at least ${m})`);
  say(R.wall[0] <= 3, `inside a wall for over a second (at most 3): ${R.wall.join(' ')}`); say(R.veh[0] <= 3, `inside a vehicle's body: ${R.veh.join(' ')}`); say(!R.jump[0], `jumps: ${R.jump.join(' ')}`); say(!R.edge[0], `beyond the platform edge: ${R.edge.join(' ')}`);
  const m = R.n.slice(up > 2 ? 6 : 1), lo = Math.min(...m), hi = Math.max(...m); say(hi <= lo * 1.5 + 8, `number of people stays between ${lo} and ${hi}`); console.log(`       people module ${R.cpu} ms a frame, worst ${R.worst}; carried: ${Object.entries(R.items).map(q => q.join(' ')).join(', ')}`);
}
console.log(bad ? `${bad} problem(s)` : 'all fine'); await b.close(); process.exit(bad ? 1 : 0);
