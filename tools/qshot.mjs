/* Quick screenshots: nothing is drawn while the city loads. node tools/qshot.mjs <name> <url> <quality> <WxH> "<extra query>" "x,+y,z,yaw,pitch" ...      -> .shots/<name>_<i>.png */
import { createRequire } from 'module'; const { chromium } = createRequire(import.meta.url)('playwright');
const [name, url, Q, wh, query, ...cams] = process.argv.slice(2), [width, height] = wh.split('x').map(Number);
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), p = await b.newPage({ viewport: { width, height } }), seen = new Map(); p.on('pageerror', e => console.log('ERR', e.message)); p.on('console', m => { if (m.type() === 'error' || (m.type() === 'warning' && !/GL Driver/.test(m.text()))) seen.set(m.text().slice(0, 600), 1); });
await p.addInitScript(() => { window.__skip = 1; let v; Object.defineProperty(window, '__sim', { configurable: true, get: () => v, set(e) { v = e; let f = e.render; Object.defineProperty(e, 'render', { get: () => window.__skip ? () => { } : f, set(g) { f = g; } }); } }); });
const c0 = cams[0].split(','); await p.goto(`${url}?q=${Q}&auto=0&nointro=1&skip=audio&${query}&cam=${encodeURIComponent(cams[0])}`, { waitUntil: 'commit' }); await p.waitForFunction(() => window.__sim?.loaded, null, { timeout: 60000 }); void c0;
for (let i = 0; i < cams.length; i++) {
  await p.evaluate(async ([c, first, wait]) => { const e = window.__sim, v = c.split(','); window.__skip = 1; e.paused = false; if (!first) e.setCam(+v[0], v[1], +v[2], +(v[3] || 0), +(v[4] || 0)); const t = performance.now(); let q = 0; while (performance.now() - t < wait && q < 5) { await new Promise(r => setTimeout(r, 200)); q = e.idle ? q + 1 : 0; } e.paused = true; e.setCam(+v[0], v[1], +v[2], +(v[3] || 0), +(v[4] || 0)); window.__skip = 0; for (let k = 0; k < 14; k++) e.step(k ? 1 / 60 : 0.001); }, [cams[i], !i, +(process.env.WAIT || 14000)]);
  await p.screenshot({ path: new URL(`../.shots/${name}_${i}.png`, import.meta.url).pathname, timeout: 60000 }); console.log(name, i);
}
for (const k of seen.keys()) console.log('[console]', k); await b.close();
