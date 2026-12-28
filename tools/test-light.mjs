/* The new start area must stay cheap: what one frame draws, lights, uploads and works out, and that nothing is compiled once the visitor is in. Counts, not frame times, so it means the same on every computer. node tools/test-light.mjs [url] */
import { createRequire } from 'module'; const { chromium } = createRequire(import.meta.url)('playwright');
const url = process.argv[2] || 'http://127.0.0.1:5173/', b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }); let bad = 0; const ok = (n, v, x = '') => { if (!v) bad++; console.log(v ? 'ok  ' : 'FAIL', n, x); };
const SPOTS = { start: [171, 47, -86], front: [60, -250, 250], spadina: [-560, 60, 170], bremner: [-60, 130, 70] };
//         draws, triangles (k), draws and triangles (k) into the sun's shadow maps, targets drawn into, KB uploaded, script ms: each per frame, standing still
const MAX = { low: [59, 150, 9, 28, 20, 40, 2.5], medium: [66, 165, 13, 42, 23, 40, 2.5] };
const hook = () => {      // draws are counted; after loading they are no longer carried out, which only saves this test time
  const P = WebGL2RenderingContext.prototype, G = window.__G = { n: 0, tris: 0, sn: 0, st: 0, rt: new Set(), kb: 0, links: [], skip: false, sh: false }, draw = (t) => { G.n++; G.tris += t; if (G.sh) { G.sn++; G.st += t; } }, size = (a) => a?.byteLength ?? (typeof a === 'number' ? a : 0);
  for (const [k, f] of [['drawElements', a => a[1] / 3], ['drawArrays', a => a[2] / 3], ['drawElementsInstanced', a => a[1] / 3 * a[4]], ['drawArraysInstanced', a => a[2] / 3 * a[3]]]) { const u = P[k]; P[k] = function (...a) { draw(f(a)); if (!G.skip) return u.apply(this, a); }; }
  const ge = P.getExtension; P.getExtension = function (n) { const x = ge.call(this, n); if (x && n === 'WEBGL_multi_draw' && !x.__h) { x.__h = 1; const m = x.multiDrawElementsWEBGL.bind(x); x.multiDrawElementsWEBGL = (mode, c, co, t, o, oo, n) => { let s = 0; for (let i = 0; i < n; i++) s += c[co + i]; draw(s / 3); if (!G.skip) m(mode, c, co, t, o, oo, n); }; } return x; };
  for (const [k, f] of [['bufferData', a => size(a[1])], ['bufferSubData', a => a[4] ? a[4] * a[2].BYTES_PER_ELEMENT : size(a[2])], ['texSubImage2D', a => a.length > 8 && a.at(-1)?.BYTES_PER_ELEMENT ? a[4] * a[5] * 4 * a.at(-1).BYTES_PER_ELEMENT : size(a.at(-1))]]) { const u = P[k]; P[k] = function (...a) { G.kb += f(a) / 1024; return u.apply(this, a); }; }
  const ss = P.shaderSource, name = new WeakMap(); P.shaderSource = function (s, t) { name.set(s, /#define SHADER_NAME (\S+)/.exec(t)?.[1]); return ss.call(this, s, t); }; const at = P.attachShader, prog = new WeakMap(); P.attachShader = function (p, s) { prog.set(p, name.get(s) || prog.get(p)); return at.call(this, p, s); };
  const lk = P.linkProgram; P.linkProgram = function (p) { G.links.push(prog.get(p) || '?'); return lk.call(this, p); };
};
for (const q of ['low', 'medium']) {
  const p = await b.newPage({ viewport: { width: 640, height: 360 } }), errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text().slice(0, 200)); });
  await p.addInitScript(hook); await p.goto(`${url}?q=${q}&auto=0&weather=clear`, { waitUntil: 'commit' });
  await p.waitForFunction(() => window.__sim?.loaded && !window.tosimWall?.up, null, { timeout: 60000 }); await p.evaluate(() => { __G.atStart = __G.links.length; __G.skip = true; }); await p.waitForTimeout(1500);
  for (const n in SPOTS) {
    const r = await p.evaluate(async ({ c, n }) => {
      const e = window.__sim, G = window.__G, R = e.renderer; e.ctx.services.get('player').teleport(...c); await new Promise(r => setTimeout(r, n === 'start' ? 1200 : 2500)); e.paused = true;
      if (!R.__h) { R.__h = 1; const s = R.setRenderTarget; R.setRenderTarget = function (t) { G.rt.add(t); G.sh = !!t && /shadow/i.test(t.name + (t.texture?.name || '') + (t.depthTexture?.name || '')); return s.apply(this, arguments); }; }
      for (let i = 0; i < 240; i++) { e.step(1 / 60); if (i % 20 === 0) await new Promise(r => setTimeout(r, 0)); }      // everything that follows the camera has settled
      const N = 120, J = []; let rt = 0; Object.assign(G, { n: 0, tris: 0, sn: 0, st: 0, kb: 0 }); for (let i = 0; i < N; i++) { G.rt.clear(); const t = performance.now(); e.step(1 / 60); J.push(performance.now() - t); rt += G.rt.size; if (i % 20 === 0) await new Promise(r => setTimeout(r, 0)); }
      e.paused = false; J.sort((a, b) => a - b); return [G.n / N, G.tris / N / 1e3, G.sn / N, G.st / N / 1e3, rt / N, G.kb / N, J[N >> 1]]; }, { c: SPOTS[n], n });
    const over = ['draws', 'triangles (k)', 'shadow draws', 'shadow triangles (k)', 'targets', 'KB uploaded', 'script ms'].filter((_, i) => r[i] > MAX[q][i]); ok(`${q} ${n}: draws ${r[0].toFixed(0)}, triangles ${r[1].toFixed(0)}k, in shadow maps ${r[2].toFixed(1)} and ${r[3].toFixed(0)}k, targets ${r[4].toFixed(1)}, uploads ${r[5].toFixed(1)} KB, script ${r[6].toFixed(2)} ms`, !over.length, over.length ? `too much: ${over.join(', ')} (limits ${MAX[q].join(', ')})` : '');
  }
  const late = await p.evaluate(async () => { const G = window.__G; for (const t of ['keydown', 'keyup']) { dispatchEvent(new KeyboardEvent(t, { code: 'KeyW', key: 'w', bubbles: true })); await new Promise(r => setTimeout(r, t === 'keydown' ? 2500 : 200)); } return [G.atStart, G.links.slice(G.atStart)]; });
  ok(`${q}: no shader compiled after the start page opened`, late[0] > 20 && !late[1].length, `${late[0]} before, then ${late[1].join(' ') || 'none'}`); ok(`${q}: no errors`, !errs.length, [...new Set(errs)].slice(0, 3).join(' | ')); await p.close();
}
console.log(bad ? bad + ' FAILED' : 'all passed'); await b.close(); process.exit(bad ? 1 : 0);
