import * as THREE from 'three';
import { TILE, inRange, pointInPoly } from '../../core/util.js';
import { url } from '../../core/loader.js';
import { CELL, NC } from './consts.js';
import { tileMaterial, guardMaterial } from './material.js';
import { sharedUniforms } from './shared.js';
import { RangeMesh, Pages } from '../../core/ranges.js';
export const order = 30;

/** Buildings: mid tiles (<= R2), reduced tiles (<= R3), relief cells of 128 m near the camera, far blocks to the horizon. */
export default async function create(ctx) {
  const root = new THREE.Group(); root.name = 'buildings'; ctx.scene.add(root);
  const S = sharedUniforms(ctx), mat = tileMaterial(ctx), gmat = guardMaterial(ctx), lowQ = () => ctx.quality.name === 'low';
  // ---- worker pool (tile-affine so cached tiles are reused)
  const NW = 2, workers = [], pend = new Map(); let jid = 0; const excl = ctx.exclusions.list.filter(e => e.kinds.includes('building')).map(e => ({ bb: e.bb, poly: e.poly }));
  for (let i = 0; i < NW; i++) { const w = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }); w.postMessage({ init: url(''), excl }); w.onmessage = ({ data }) => { const p = pend.get(data.id); pend.delete(data.id); if (data.error) console.error('buildings worker', data.error); if (data.r?.err) console.warn('buildings geometry', data.r.err); p?.(data.r); }; w.onerror = (e) => console.error('buildings worker', e.message); workers.push(w); }
  const call = (job, o, w) => new Promise(r => { const id = ++jid; pend.set(id, r); workers[w % NW].postMessage({ id, job, ...o }); });
  const aff = (tx, tz) => Math.abs(tx + tz * 2) % NW;
  // ---- geometry upload queue: at most ~4 MB enters the scene per frame
  const queue = []; const later = (bytes, fn) => new Promise(r => queue.push([bytes, () => r(fn())]));
  const bytes = (g) => g ? g.nv * 44 + g.idx.byteLength : 0;
  const free = function () { this.array = null; };
  function attrs(g) { const A = (a, n, norm) => { const b = new THREE.BufferAttribute(a, n, norm); b.onUpload(free); return b; }; return { position: A(g.pos, 3), normal: A(g.nor, 4, true), uv: A(g.uv, 2), aCell: A(g.cell, 2), aSize: A(g.size, 2), aWin: A(g.win, 4, true), aKind: A(g.knd, 4), aCol: A(g.clr, 4, true), index: A(g.idx, 1) }; }
  function geom(a, start, count, bs) { const g = new THREE.BufferGeometry(); for (const k in a) if (k !== 'index') g.setAttribute(k, a[k]); g.setIndex(a.index); if (count != null) g.setDrawRange(start, count); g.boundingSphere = bs; return g; }
  const sphere = (x0, y0, z0, x1, y1, z1) => new THREE.Sphere(new THREE.Vector3((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), Math.hypot(x1 - x0, y1 - y0, z1 - z0) / 2);
  function mesh(g, m, tx, tz, cast = false) { const o = new THREE.Mesh(g, m); o.position.set(tx * TILE, 0, tz * TILE); o.castShadow = cast; o.receiveShadow = true; o.matrixAutoUpdate = false; o.updateMatrix(); o.updateMatrixWorld(true); return o; }

  // shadow-only mesh: the lighting module culls casters by the geometry's sphere, the main camera by the object's (empty) one, so it costs nothing outside the shadow passes
  const xmat = new THREE.MeshBasicMaterial(), NONE = new THREE.Sphere(new THREE.Vector3(), -1e12); xmat.name = 'building-shadow';
  const caster = (pos, idx, start, count, bs, tx, tz) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', pos); g.setIndex(idx); if (count != null) g.setDrawRange(start, count); g.boundingSphere = bs; const o = mesh(g, xmat, tx, tz, true); o.receiveShadow = false; o.boundingSphere = NONE; o.name = 'building-shadow'; root.add(o); return o; };
  // the same for many pieces at once (core/ranges.js): one draw per tile, relief cells share buffers
  const box = (x0, y0, z0, x1, y1, z1, tx, tz) => new THREE.Box3(new THREE.Vector3(x0 + tx * TILE, y0, z0 + tz * TILE), new THREE.Vector3(x1 + tx * TILE, y1, z1 + tz * TILE));
  const ranged = (g, m, tx, tz, name) => { const o = new RangeMesh(ctx, g, m); o.position.set(tx * TILE, 0, tz * TILE); o.receiveShadow = m === mat; o.castShadow = m !== mat; o.matrixAutoUpdate = false; o.updateMatrix(); o.updateMatrixWorld(true); o.name = name; o.ibytes = g.index.array.BYTES_PER_ELEMENT; root.add(o); return o; };
  const pages = { main: new Pages(ctx, root, mat, { name: 'building-cells', verts: 120000, indices: 200000 }), guard: new Pages(ctx, root, gmat, { name: 'building-guards', verts: 30000, indices: 50000, renderOrder: 3 }), cast: new Pages(ctx, root, xmat, { name: 'building-shadow', verts: 120000, indices: 120000, cast: true, receive: false }) };
  const lay = (g) => ({ position: [g.pos, 3], normal: [g.nor, 4, true], uv: [g.uv, 2], aCell: [g.cell, 2], aSize: [g.size, 2], aWin: [g.win, 4, true], aKind: [g.knd, 4], aCol: [g.clr, 4, true] });
  // ---- tiles (lod 2 / 3)
  const tiles = new Map();       // key -> live tile record
  const reds = new Map();
    function makeTile(tx, tz, lod, r) {
    const t = { tx, tz, lod, key: tx + '_' + tz, meshes: [], rg: [], cells: new Map(), q: r.q || null, dirty: false }; const a = t.attrs = attrs(r.g), R = r.ranges, Y = r.ys;
    if (r.x) { const A = (v, n) => { const b = new THREE.BufferAttribute(v, n); b.onUpload(free); return b; }, pos = A(r.x.pos, 3), idx = A(r.x.idx, 1), b = r.x.b; const g = new THREE.BufferGeometry(); g.setAttribute('position', pos); g.setIndex(idx); const o = ranged(g, xmat, tx, tz, 'building-shadow'); for (let k = 0; k < 16; k++) if (r.x.r[k * 2 + 1]) o.range(r.x.r[k * 2], r.x.r[k * 2 + 1], box(...b.subarray(k * 6, k * 6 + 6), tx, tz), { main: false }); t.meshes.push(o); }
    if (lod === 3) { const m = mesh(geom(a, 0, null, sphere(-60, r.minY - 2, -60, TILE + 60, r.maxY, TILE + 60)), mat, tx, tz); root.add(m); t.meshes.push(m); t.main = m; t.split = r.split; t.all = r.g.ni; t.gy = ctx.heightAt((tx + 0.5) * TILE, (tz + 0.5) * TILE); houses(t); }
    else { const o = ranged(geom(a, 0, null, null), mat, tx, tz, 'building-tile'); t.meshes.push(o); for (let c = 0; c < NC * NC; c++) { const n = R[c * 2 + 1], cx = c % NC, cz = c / NC | 0; t.rg.push(n ? o.range(R[c * 2], n, box(cx * CELL - 45, Y[c * 2] - 2, cz * CELL - 45, (cx + 1) * CELL + 45, Y[c * 2 + 1], (cz + 1) * CELL + 45, tx, tz)) : null); } }
    reds.set(t.key, [tx * TILE, tz * TILE, r.reds]); redDirty = true; return t;
  }
  /** distant houses hide behind everything else for a camera at street level: draw them only from above the roofs */
  const above = (t) => ctx.camera.position.y - t.gy > (t.up ? 20 : 26);
  function houses(t) { const up = above(t); if (up === t.up) return; t.up = up; const n = up ? t.all : t.split; t.main.geometry.setDrawRange(0, n); t.main.visible = n > 0; }
  function dropTile(t) { for (const c of t.cells.values()) dropCell(c); t.cells.clear(); for (const m of t.meshes) { root.remove(m); m.rangeMesh ? m.dispose() : m.geometry.dispose(); } if (tiles.get(t.key) === t) { tiles.delete(t.key); if (reds.delete(t.key)) redDirty = true; } farDirty = true; }
  const load = (lod) => async (tx, tz) => { if (lod === 2) await ctx.terrain.load(tx, tz); const r = await call('tile', { tx, tz, lod, q: true }, aff(tx, tz)); if (!r || !r.g) return { empty: true, q: r?.q, tx, tz }; return later(bytes(r.g) + (r.x ? r.x.pos.byteLength + r.x.idx.byteLength : 0), () => { const t = makeTile(tx, tz, lod, r); tiles.set(t.key, t); farDirty = true; return t; }); };
  const layer = ctx.tiles.layer({ name: 'buildings', priority: -300, lods: [{ radius: 920, load: load(2) }, { radius: 3300, load: load(3) }], unload: (h) => { if (!h.empty) dropTile(h); } });

  // ---- relief cells
  const cellMeshes = (r, tx, tz, c) => { const o = { parts: [] }, cx = c % NC, cz = c / NC | 0, at = { x: tx * TILE, y: 0, z: tz * TILE }, bb = () => box(cx * CELL - 45, r.minY - 2, cz * CELL - 45, (cx + 1) * CELL + 45, r.maxY + 8, (cz + 1) * CELL + 45, tx, tz), put = (k, a, i, q) => o.parts.push([k, pages[k].add(a, i, at, bb(), q)]);
    if (r.g) { const L = lay(r.g); put('main', L, r.g.idx, { shadow: false }); if (r.x) put('cast', { position: L.position }, r.x, { main: false, shadow: true }); } if (r.t) put('guard', lay(r.t), r.t.idx, { shadow: false, reach: 0 }); if (r.lamps.length) { const L = ctx.services.get('lighting'); if (L?.addLights) { o.lk = `b:${tx}_${tz}_${c}`; try { const a = []; for (let i = 0; i < r.lamps.length && i < 180; i += 3) a.push({ x: r.lamps[i] + tx * TILE, y: r.lamps[i + 1], z: r.lamps[i + 2] + tz * TILE, color: 0xffc98a, intensity: 6, range: 7, nightOnly: true }); L.addLights(o.lk, a); } catch { o.lk = null; } } } reliefSolids(o, r, tx, tz, c); return o; };
  function dropCell(c) { if (!c.o) return; for (const [k, r] of c.o.parts) pages[k].remove(r); c.o.parts.length = 0; if (c.o.lk) ctx.services.get('lighting')?.removeKey?.(c.o.lk); if (c.o.sk) { c.o.sk.dead = true; ctx.collision.removeKey(c.o.sk.k); } c.o = null; c.lod = -1; }
  let cellBusy = 0; const cand = [];
  function updateCells(p) {
    const vs = ctx.quality.viewScale, R0 = (lowQ() ? 80 : 180) * vs, R1 = (lowQ() ? 180 : 380) * vs; cand.length = 0; const agl = Math.max(0, p.y - ctx.heightAt(p.x, p.z));
    for (const t of tiles.values()) { if (t.lod !== 2) continue; const ox = t.tx * TILE, oz = t.tz * TILE; if (p.x < ox - R1 * 1.3 || p.x > ox + TILE + R1 * 1.3 || p.z < oz - R1 * 1.3 || p.z > oz + TILE + R1 * 1.3) { if (t.cells.size) { for (const c of t.cells.values()) dropCell(c); t.cells.clear(); for (let c = 0; c < NC * NC; c++) refresh(t, c); } continue; }
      for (let c = 0; c < NC * NC; c++) { if (!t.rg[c]) continue; const x0 = ox + (c % NC) * CELL, z0 = oz + (c / NC | 0) * CELL, dx = Math.max(x0 - p.x, 0, p.x - x0 - CELL), dz = Math.max(z0 - p.z, 0, p.z - z0 - CELL), d = Math.hypot(dx, dz, Math.max(0, agl - 60)); let e = t.cells.get(c); const cur = e?.lod ?? -1; const h = 1.15; const want = d < R0 * (cur === 0 ? h : 1) ? 0 : d < R1 * (cur >= 0 ? h : 1) ? 1 : -1;
        if (want < 0) { if (e && !e.busy) { dropCell(e); t.cells.delete(c); refresh(t, c); } continue; } if (!e) t.cells.set(c, e = { lod: -1, o: null, busy: false }); if (cur !== want && !e.busy) cand.push([d + want * 60, t, c, e, want]); } }
    cand.sort((a, b) => a[0] - b[0]); for (const [, t, c, e, want] of cand) { if (cellBusy >= 6) break; e.busy = true; cellBusy++; call('cell', { tx: t.tx, tz: t.tz, cell: c, lod: want }, aff(t.tx, t.tz)).then(r => later(r ? bytes(r.g) + bytes(r.t) : 0, () => { cellBusy--; e.busy = false; if (t.cells.get(c) !== e) return; const old = e.o; e.o = null; if (old) dropCell({ o: old }); e.o = r ? cellMeshes(r, t.tx, t.tz, c) : { parts: [] }; e.lod = want; refresh(t, c); })); }
    return cand.length;
  }
  function refresh(t, c) { if (t.rg[c]) t.rg[c].main = !t.cells.get(c)?.o; }

  // ---- far blocks: the horizon. ranges of tiles that are streamed in are skipped.
  const far = []; let farDirty = true, redDirty = true, farLeft = 0;
  const FT = TILE * 4; const blocks = []; for (let bz = -6; bz <= 1; bz++) for (let bx = -6; bx <= 5; bx++) blocks.push([bx, bz]); blocks.sort((a, b) => Math.hypot(a[0] + 0.5, a[1] + 1) - Math.hypot(b[0] + 0.5, b[1] + 1));
  if (ctx.params.get('far') !== '0') { farLeft = blocks.length; (async () => { for (const [bx, bz] of blocks) { const r = await call('far', { bx, bz }, 1); if (r?.g) await later(bytes(r.g), () => { const a = attrs(r.g), sph = sphere(-80, r.minY - 5, -80, FT + 80, r.maxY, FT + 80), nt = r.ranges[32] || 0, f = { bx, bz, R: r.ranges, a, sph, nt, n: r.g.ni, gy: ctx.heightAt((bx + 0.5) * FT, (bz + 0.5) * FT), full: mesh(geom(a, 0, null, sph), mat, bx * 4, bz * 4), sub: [] }; root.add(f.full); far.push(f); reds.set(`f${bx}_${bz}`, [bx * FT, bz * FT, r.reds]); redDirty = farDirty = true; }); farLeft--; } })(); }
  function updateFar() { farDirty = false; for (const f of far) { let hid = 0; for (let c = 0; c < 16; c++) if (tiles.has((f.bx * 4 + c % 4) + '_' + (f.bz * 4 + (c >> 2)))) hid |= 1 << c; const up = above(f); if (hid === f.hid && up === f.up) continue; f.hid = hid; f.up = up; for (const m of f.sub) root.remove(m); f.sub.length = 0; f.full.geometry.setDrawRange(0, up ? f.n : f.nt); f.full.visible = !hid && (up || f.nt > 0); if (!hid || hid === 65535) continue;
      for (let L = 0; L < (up ? 32 : 16); L += 16) for (let c = 0; c < 16;) { const k = (L + c) * 2; if (hid >> c & 1 || !f.R[k + 1]) { c++; continue; } let e = c, n = 0; while (e < 16 && !(hid >> e & 1)) { n += f.R[(L + e) * 2 + 1]; e++; } const m = mesh(geom(f.a, f.R[k], n, f.sph), mat, f.bx * 4, f.bz * 4); root.add(m); f.sub.push(m); c = e; } } }

  // ---- red aviation lights: one Points draw, never smaller than ~1.5 px
  const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(3), 3)); const rmat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uNight: ctx.env.uniforms.uNight, uTime: ctx.env.uniforms.uTime, uH: { value: 540 } }, vertexShader: 'uniform float uNight,uTime,uH; varying float vI; void main(){ vec4 p=modelViewMatrix*vec4(position,1.); gl_Position=projectionMatrix*p; float s=uH*.9/max(1.,-p.z); gl_PointSize=clamp(s,2.2,26.); float ph=fract(position.x*.137+position.z*.071); vI=uNight*(.45+.55*smoothstep(-.2,.5,sin(uTime*3.1+ph*6.28)))*clamp(s/2.2,.25,1.); }', fragmentShader: 'varying float vI; void main(){ float d=length(gl_PointCoord-.5)*2.; float a=exp(-d*d*5.)-.0067; if(a<=0.) discard; gl_FragColor=vec4(vec3(1.,.09,.03)*a*vI*2.2,a); }' }); rmat.toneMapped = false; const redPts = new THREE.Points(rg, rmat); redPts.frustumCulled = false; redPts.renderOrder = 5; root.add(redPts);
  function updateReds() { redDirty = false; let n = 0; const seen = new Set(), out = []; for (const [k, [ox, oz, a]] of reds) { if (!a) continue; for (let i = 0; i < a.length; i += 3) { const x = a[i] + ox, z = a[i + 2] + oz; if (k[0] === 'f' && tiles.has(Math.floor(x / TILE) + '_' + Math.floor(z / TILE))) continue; out.push(x, a[i + 1], z); n++; } } rg.dispose(); rg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(out.length ? out : 3), 3)); rg.setDrawRange(0, n); }

  // ---- city height map for reflections and canyon occlusion
  let cityAt = null, cityBusy = false; const CN = lowQ() ? 512 : 1024, CM = lowQ() ? 4 : 2;
  function updateCity(p) { if (cityBusy || (cityAt && Math.hypot(p.x - cityAt[0], p.z - cityAt[1]) < 260)) return; cityBusy = true; const x = p.x, z = p.z; call('city', { x, z, n: CN, m: CM }, 0).then(r => later(CN * CN * 4, () => { cityBusy = false; cityAt = [x, z]; if (!r) return; const t = new THREE.DataTexture(r.data, r.n, r.n); t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.needsUpdate = true; S.bCity.value.dispose(); S.bCity.value = t; S.bCityO.value.set(r.a0, r.b0, 1 / (r.n * r.m), 1); })); }

  // ---- queries
  const ringOf = (q, i, ox, oz) => { const r = q.ring0[i], a = q.vert0[r], b = q.vert0[r + 1], o = []; for (let k = a; k < b; k++) o.push([q.xz[k * 2] / 40 - 256 + ox, q.xz[k * 2 + 1] / 40 - 256 + oz]); return o; };
  const qidx = (t) => { if (t.bins) return t.bins; const m = t.bins = new Map(), q = t.q, ox = t.tx * TILE, oz = t.tz * TILE; t.polys = []; for (let i = 0; i < q.n; i++) { if (q.skip[i]) { t.polys.push(null); continue; } const p = ringOf(q, i, ox, oz); t.polys.push(p); let a = 1e9, b = -1e9, c = 1e9, d = -1e9; for (const [x, z] of p) { a = Math.min(a, x); b = Math.max(b, x); c = Math.min(c, z); d = Math.max(d, z); } for (let x = Math.floor(a / 32); x <= Math.floor(b / 32); x++) for (let z = Math.floor(c / 32); z <= Math.floor(d / 32); z++) { const k = x * 65536 + z; let l = m.get(k); if (!l) m.set(k, l = []); l.push(i); } } return m; };
  const info = (t, i) => { const q = t.q, b = q.base[i] * 0.05; return { id: q.id[i], name: q.names[i] || null, height: (q.h[i] + q.rh[i]) * 0.05, base: b, min: q.min[i] * 0.05, eave: q.h[i] * 0.05, storeys: q.fl[i], style: q.style[i], flags: q.flags[i], poly: t.polys[i] }; };
  const around = function* (x, z) { const tx = Math.floor(x / TILE), tz = Math.floor(z / TILE), k = Math.floor(x / 32) * 65536 + Math.floor(z / 32); for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const t = tiles.get((tx + i) + '_' + (tz + j)); if (!t?.q || (i || j) && t.lod !== 2 && !t.bins) continue; for (const n of qidx(t).get(k) || []) yield [t, n]; } };
  const find = (x, z) => { let best = null, bh = -1e9; for (const [t, i] of around(x, z)) { const p = t.polys[i], h = (t.q.base[i] + t.q.h[i]) * 0.05; if (h > bh && pointInPoly(x, z, p)) { bh = h; best = [t, i]; } } return best; };
  ctx.services.provide('buildings', {
    /** tallest volume covering x,z */
    at: (x, z) => { const f = find(x, z); return f ? info(...f) : null; },
    /** world y of the (eave level) roof at x,z or null */
    roofY: (x, z) => { const f = find(x, z); return f ? (f[0].q.base[f[1]] + f[0].q.h[f[1]]) * 0.05 : null; },
    /** first wall or roof hit: {t,x,y,z,nx,nz,building} */
    raycast: (o, d, max = 500) => { let best = null, bt = max; const seen = new Set(), hl = Math.hypot(d.x, d.z) || 1e-6; for (let s = 0; s < max; s += 14) { if (s - 60 > bt) break; const x = o.x + d.x * s, z = o.z + d.z * s; for (const [t, i] of around(x, z)) { const k = t.key + i; if (seen.has(k)) continue; seen.add(k); const p = t.polys[i], q = t.q, y0 = (q.base[i] + q.min[i]) * 0.05 - 1, y1 = (q.base[i] + q.h[i]) * 0.05; for (let a = 0, b = p.length - 1; a < p.length; b = a++) { const A = p[b], B = p[a], ex = B[0] - A[0], ez = B[1] - A[1], den = d.x * ez - d.z * ex; if (Math.abs(den) < 1e-9) continue; const T = ((A[0] - o.x) * ez - (A[1] - o.z) * ex) / den, u = ((A[0] - o.x) * d.z - (A[1] - o.z) * d.x) / den; if (T <= 0 || T >= bt || u < 0 || u > 1) continue; const y = o.y + d.y * T; if (y < y0 || y > y1) continue; const l = Math.hypot(ex, ez); bt = T; let nx = ez / l, nz = -ex / l; if (nx * d.x + nz * d.z > 0) { nx = -nx; nz = -nz; } best = { t: T, x: o.x + d.x * T, y, z: o.z + d.z * T, nx, ny: 0, nz, tile: t, i }; } if (d.y < 0 && o.y > y1) { const T = (y1 - o.y) / d.y; if (T < bt && pointInPoly(o.x + d.x * T, o.z + d.z * T, p)) { bt = T; best = { t: T, x: o.x + d.x * T, y: y1, z: o.z + d.z * T, nx: 0, ny: 1, nz: 0, tile: t, i }; } } } } if (best) { best.building = info(best.tile, best.i); delete best.tile; delete best.i; } return best; },
    uniforms: S,
    /** fully drawn tiles (outlines in t.q), for the culling module */ occluders: () => [...tiles.values()].filter(t => t.lod === 2 && t.q),
  });
  // ---- collision. Walls come from the worker on their own, ahead of the tile's meshes, for the tiles around the player and the camera; the relief (porches, steps, bays) with its cell
  const walls = new Map(), adding = [], REACH = 420, OVER = 70; const near = (tx, tz, x, z) => Math.hypot(Math.max(tx * TILE - x, 0, x - (tx + 1) * TILE), Math.max(tz * TILE - z, 0, z - (tz + 1) * TILE));
  function askWalls(p) { for (let tz = Math.floor((p.z - REACH) / TILE); tz <= Math.floor((p.z + REACH) / TILE); tz++) for (let tx = Math.floor((p.x - REACH) / TILE); tx <= Math.floor((p.x + REACH) / TILE); tx++) { const k = tx + '_' + tz; if (!inRange(tx, tz) || walls.has(k) || near(tx, tz, p.x, p.z) > REACH) continue; const w = { tx, tz, k, ready: false, i: 0, d: null }; walls.set(k, w); call('solids', { tx, tz }, aff(tx, tz)).then(r => { if (walls.get(k) !== w) return; if (!r) w.ready = true; else { w.d = r; adding.push(w); } }); } }
  function addWalls() { let n = 260; while (n > 0 && adding.length) { const w = adding[0], d = w.d, ox = w.tx * TILE, oz = w.tz * TILE, out = []; if (w.box) { if (w.dead) { adding.shift(); continue; } for (; n > 0 && w.i < d.length; w.i += 10, n--) { const o = w.i; out.push({ poly: [[d[o] + ox, d[o + 1] + oz], [d[o + 2] + ox, d[o + 3] + oz], [d[o + 4] + ox, d[o + 5] + oz], [d[o + 6] + ox, d[o + 7] + oz]], y0: d[o + 8], y1: d[o + 9] }); } ctx.collision.addSolids(w.k, out); if (w.i >= d.length) { adding.shift(); w.d = null; } continue; }
    if (walls.get(w.k) !== w) { adding.shift(); continue; } for (; n > 0 && w.i < d.y0.length; w.i++, n--) { const i = w.i, poly = [], u = d.un[i], s = { poly, y0: d.y0[i], y1: d.y1[i] }; for (let k = d.start[i]; k < d.start[i + 1]; k++) poly.push([d.xz[k * 2] + ox, d.xz[k * 2 + 1] + oz]); if (u) { s.under = []; for (let k = (u >> 6) - 1, e = k + (u & 63); k < e; k++) { const q = d.seg.subarray(k * 5, k * 5 + 5); s.under.push([q[0] + ox, q[1] + oz, q[2] + ox, q[3] + oz, q[4]]); } } out.push(s); } ctx.collision.addSolids('b:' + w.k, out); if (w.i >= d.y0.length) { adding.shift(); w.ready = true; w.d = null; } } }
  function updateWalls(p) { askWalls(p); const q = ctx.services.get('player')?.position; if (q && Math.hypot(q.x - p.x, q.z - p.z) > 60) askWalls(q); for (const w of walls.values()) if (near(w.tx, w.tz, p.x, p.z) > 760 && !(q && near(w.tx, w.tz, q.x, q.z) < 760)) { walls.delete(w.k); ctx.collision.removeKey('b:' + w.k); } }
  const reliefSolids = (o, r, tx, tz, c) => { if (!r.s?.length) return; o.sk = { k: `bc:${tx}_${tz}_${c}`, box: true, tx, tz, d: r.s, i: 0, dead: false }; adding.push(o.sk); };
  /** are the porches and steps around x,z in place as well? (only asked where somebody has just been put down) */
  ctx.collision.near.set('buildings', (x, z) => { for (const [a, b] of [[-14, -14], [14, -14], [-14, 14], [14, 14]]) { const X = x + a, Z = z + b, tx = Math.floor(X / TILE), tz = Math.floor(Z / TILE); if (!inRange(tx, tz)) continue; const t = tiles.get(tx + '_' + tz); if (!t || t.lod !== 2) return false; const c = Math.floor((X - tx * TILE) / CELL) + NC * Math.floor((Z - tz * TILE) / CELL); if (!t.rg[c]) continue; const e = t.cells.get(c); if (!e || e.lod !== 0 || e.o?.sk?.d) return false; } return true; });
  /** are the walls around x,z in place? (Collision.ready: nobody walks where they are not) */
  ctx.collision.gates.set('buildings', (x, z) => { let ok = true; for (let tz = Math.floor((z - OVER) / TILE); tz <= Math.floor((z + OVER) / TILE); tz++) for (let tx = Math.floor((x - OVER) / TILE); tx <= Math.floor((x + OVER) / TILE); tx++) if (inRange(tx, tz) && !walls.get(tx + '_' + tz)?.ready) ok = false; if (!ok) askWalls({ x, z }); return ok; });

  let f = 0; const size = new THREE.Vector2(); const api = { busy: true, stats: () => ({ tiles: tiles.size, far: far.length, queue: queue.length }), update() {
    const p = ctx.camera.position; f++; let b = 4.5e6; while (queue.length && b > 0) { const [n, fn] = queue.shift(); b -= n + 2e5; fn(); }
    let want = 0; if (f % 8 === 2) { api.want = want = updateCells(p); updateCity(p); } if (f % 8 === 5) { for (const t of tiles.values()) if (t.main) houses(t); for (const q of far) if (above(q) !== q.up) farDirty = true; } if (farDirty && f % 4 === 0) updateFar(); if (redDirty && f % 20 === 0) updateReds(); if (f % 6 === 1) updateWalls(p); if (adding.length) addWalls();
    S.bOpt.value.w = ctx.env.time; ctx.renderer.getDrawingBufferSize(size); rmat.uniforms.uH.value = size.y;
    api.busy = !S.ready || queue.length > 0 || cellBusy > 0 || cityBusy || farLeft > 0 || !!api.want || f < 10;
  } };
  return api;
}
