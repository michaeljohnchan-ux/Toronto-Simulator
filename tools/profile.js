// Where the frame goes: node tools/shot.mjs --name prof --q medium --eval "$(cat tools/profile.js)"  (per scene root: draw calls and triangles in all passes; per module: update ms)
(async () => {
  const e = window.__sim, r = e.renderer, N = 4, by = {}, ms = {}, un = [];
  const root = (o) => { let p = o; const path = []; while (p.parent && p.parent !== e.scene) { if (p.name) path.push(p.name); p = p.parent; } return (p.name || path.pop() || p.material?.name || p.type) + (p.parent ? '' : '*'); };
  const f = r.renderBufferDirect; r.renderBufferDirect = function (cam, sc, g, m, o, gr) {
    const c0 = r.info.render.calls, t0 = r.info.render.triangles; f.apply(this, arguments); const pass = cam.isOrthographicCamera ? 'ortho' : cam === e.camera ? 'main' : 'other', k = pass + ' ' + root(o), b = by[k] ??= [0, 0]; b[0] += r.info.render.calls - c0; b[1] += r.info.render.triangles - t0;
  };
  for (const [k, m] of e.modules) { const u = m.update; if (typeof u !== 'function') continue; ms[k] = []; m.update = function () { const t = performance.now(); const v = u.apply(this, arguments); ms[k].push(performance.now() - t); return v; }; un.push(() => { m.update = u; }); }
  const f0 = e.frame; while (e.frame < f0 + N) await new Promise(q => setTimeout(q, 50)); r.renderBufferDirect = f; un.forEach(q => q()); const n = e.frame - f0;
  return { frames: n, draws: Object.entries(by).sort((a, b) => b[1][1] - a[1][1]).slice(0, 45).map(([k, v]) => `${k}: ${Math.round(v[0] / n)} calls ${Math.round(v[1] / n / 1000)}k`), updateMs: Object.entries(ms).map(([k, v]) => [k, +(v.reduce((a, b) => a + b, 0) / Math.max(1, v.length)).toFixed(1)]).sort((a, b) => b[1] - a[1]).map(x => x.join(' ')).join(', ') };
})()
