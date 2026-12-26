#!/usr/bin/env node
/* Headless screenshots of the running dev server (http://127.0.0.1:5173).
   node tools/shot.mjs --name sky --only sky,ground --cam "-250,260,1500,12,-4" --cam "10,+1.7,300,0,5" [--time 14] [--month 7] [--weather rain] [--q low|medium|high]
        [--size 960x540] [--scale 1] [--wait 60] [--frames 3] [--eval "js"] [--query "a=b&c=d"] [--ua phone]
   cam = x,y,z,yawDeg(0=N,90=E),pitchDeg ; y "+1.7" = above ground. Output: .shots/<name>_<i>.png. Prints console errors and draw stats.
   A global 3-slot lock keeps the shared 4-core box alive, so calls may queue. */
import { createRequire } from 'module'; import fs from 'fs'; import path from 'path';
const { chromium } = createRequire(import.meta.url)('playwright');
const a = process.argv.slice(2), o = { cam: [], name: 'shot', size: '960x540', wait: 60, frames: 3, scale: 1, q: 'low' };
for (let i = 0; i < a.length; i += 2) { const k = a[i].replace(/^--/, ''); if (k === 'cam') o.cam.push(a[i + 1]); else o[k] = a[i + 1]; }
const ROOT = path.resolve(import.meta.dirname, '..'), out = path.join(ROOT, '.shots'); fs.mkdirSync(out, { recursive: true });
const slots = [0, 1, 2].map(i => `/tmp/claude-0/s/782012760130/scratchpad/shot.lock${i}`); let mine = null;
const alive = p => { try { process.kill(p, 0); return true; } catch { return false; } };
while (!mine) { for (const s of slots) { try { fs.writeFileSync(s, String(process.pid), { flag: 'wx' }); mine = s; break; } catch { try { if (!alive(+fs.readFileSync(s, 'utf8'))) fs.unlinkSync(s); } catch { } } } if (!mine) await new Promise(r => setTimeout(r, +o.poll || 500)); }
const free = () => { try { fs.unlinkSync(mine); } catch { } }; process.on('exit', free); for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => process.exit(1));
const t0 = Date.now(), b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-gpu-vsync', '--js-flags=--max-old-space-size=3500'] });
setTimeout(() => { console.log('HARD TIMEOUT'); process.exit(2); }, (+o.wait + 60 + o.cam.length * 60) * 1000).unref();
const [w, h] = o.size.split('x').map(Number), pg = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: +o.scale }), seen = new Map();
pg.on('console', m => { if (['error', 'warning'].includes(m.type())) { const t = m.text().slice(0, 1500); seen.set(t, (seen.get(t) || 0) + 1); } }); pg.on('pageerror', e => seen.set('PAGEERROR ' + (e.stack || e).slice(0, 800), 1));
const q = new URLSearchParams(o.query || ''); q.set('q', o.q); q.set('shot', '1'); for (const k of ['only', 'skip', 'time', 'month', 'weather']) if (o[k] != null) q.set(k, o[k]); if (!o.cam.length) o.cam.push(''); if (o.cam[0]) q.set('cam', o.cam[0]);
await pg.goto((o.url || 'http://127.0.0.1:5173/') + '?' + q, { waitUntil: 'commit' });
const settle = async (sec) => { const end = Date.now() + sec * 1000; let ok = 0; while (Date.now() < end) { const idle = await pg.evaluate(() => !!window.__sim?.idle).catch(() => false); ok = idle ? ok + 1 : 0; if (ok >= 3) return true; await new Promise(r => setTimeout(r, 250)); } return false; };
for (let i = 0; i < o.cam.length; i++) {
  if (i) await pg.evaluate(c => { const v = c.split(','); window.__sim.setCam(+v[0], v[1].trim().startsWith('+') ? v[1].trim() : +v[1], +v[2], +(v[3] || 0), +(v[4] || 0)); }, o.cam[i]);
  const ok = await settle(i ? Math.min(45, +o.wait) : +o.wait); if (o.eval && !i) { const r = await pg.evaluate(o.eval).catch(e => 'eval error ' + e); if (r !== undefined) console.log('eval:', JSON.stringify(r)); await settle(20); }
  const f0 = await pg.evaluate(() => { window.__sim && (window.__sim.renderer.info.autoReset = false); return window.__sim?.frame ?? 0; }); await pg.waitForFunction(([f, n]) => (window.__sim?.frame ?? 1e9) >= f + n, [f0, +o.frames], { timeout: 60000 }).catch(() => console.log('frame wait timed out'));
  const file = path.join(out, `${o.name}_${i}.png`); await pg.screenshot({ path: file, timeout: 90000 }).catch(e => console.log('screenshot failed', e.message));
  const s = await pg.evaluate(() => { const e = window.__sim, r = e?.renderer.info; return r && { calls: r.render.calls, tris: r.render.triangles, tex: r.memory.textures, geo: r.memory.geometries, prog: r.programs?.length, ms: Math.round((e.dt || 0) * 1000), modules: [...e.modules.keys()].join(' ') }; }).catch(() => null);
  console.log(`${file} settled=${ok} t=${((Date.now() - t0) / 1000).toFixed(1)}s`, JSON.stringify(s));
}
for (const [t, n] of seen) console.log(`[console x${n}]`, t); await b.close(); process.exit(0);
