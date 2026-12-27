/* VEGETATION. Every tree in Toronto: lidar crowns + the City's street-tree inventory (public/data/vegetation), drawn as generated mesh trees near the camera,
   octahedral impostors baked from the same models beyond, and 64 m canopy clumps past the impostor range. Seasons follow ctx.env.date, sway follows ctx.env.wind.
   Service 'trees': near(x,z,r) -> [{x,y,z,h,r,taxon}] , taxa, refresh(). */
import * as THREE from 'three';
import { TILE, hash2, inRange } from '../../core/util.js';
import { MODELS, TAXA, TI, MIX, FOREST, pickMix, pickModel, phenology } from './species.js';
import { treeMaterial } from './materials.js';
import { Impostors, CLUMP } from './impostors.js';
import { Grass } from './grass.js';
import { N_MODEL } from './glsl.js';
export const order = 60;
const SHADOW_CAP = 1500, NEAR_CAP = 220, MID_CAP = 900, FL = 8;
export default async function create(ctx) {
  const { scene, camera, env } = ctx, E = env.uniforms, group = new THREE.Group(); group.name = 'vegetation'; scene.add(group);
  const V3 = (n) => Array.from({ length: n }, () => new THREE.Vector3()), V4 = (n) => Array.from({ length: n }, () => new THREE.Vector4());
  const lin = (hex, v) => { const c = new THREE.Color(hex); v.set(c.r, c.g, c.b); };
  const U = { uTime: E.uTime, uWind: E.uWind, uCamPos: E.uCamPos, uSunDir: E.uSunDir, uSnow: E.uSnow, uResY: { value: 1080 }, uPh: { value: V4(32) }, uSum: { value: V3(32) }, uAutA: { value: V3(32) }, uAutB: { value: V3(32) }, uBarkC: { value: V3(32) }, uBloom: { value: V3(32) }, uMod: { value: V4(N_MODEL) } };
  TAXA.forEach((t, i) => { lin(t.summer, U.uSum.value[i]); U.uSum.value[i].multiply(new THREE.Vector3(.68, .78, .84)); lin(t.autA, U.uAutA.value[i]); lin(t.autB, U.uAutB.value[i]); lin(t.bark, U.uBarkC.value[i]); if (t.name !== 'birch') U.uBarkC.value[i].multiplyScalar(.66); lin(t.blossom, U.uBloom.value[i]); });
  //.load(ctx.url('textures/vegetation/' + n)); t.anisotropy = 4; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; return t; };
  const img = (n) => new Promise((ok, no) => { const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => ok(i); i.onerror = () => no(new Error('missing ' + n)); i.src = ctx.url('textures/vegetation/' + n); });
  const [ia, ib, ik] = await Promise.all(['leaf_a.webp', 'leaf_b.webp', 'bark.webp'].map(img)), tex = (i) => { const t = new THREE.Texture(i); t.anisotropy = 4; t.needsUpdate = true; return t; };
  U.uLeafA = { value: tex(ia) }; U.uLeafB = { value: tex(ib) };
  { const c = document.createElement('canvas'); c.width = 512; c.height = 2048; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(ik, 0, 0); const t = new THREE.DataArrayTexture(new Uint8Array(g.getImageData(0, 0, 512, 2048).data.buffer), 512, 512, 4); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; U.uBark = { value: t }; }

  // ---- distances ----
  const D = {}; const dist = (q) => { const low = q.name === 'low', k = low ? .62 : q.name === 'medium' ? .82 : 1, f = low ? .5 : q.name === 'medium' ? .72 : 1; D.n0 = 25 * k; D.n1 = 32 * k; D.m0 = 92 * f; D.m1 = 110 * f; D.imp = 4400; D.f1 = D.imp * ctx.tiles.scale; D.f0 = D.f1 * .86; }; dist(ctx.quality);
  const near = treeMaterial(ctx, 'mesh', U, [0, -1, D.n0, D.n1]), mid = treeMaterial(ctx, 'mesh', U, [D.n0, D.n1, D.m0, D.m1]), imp = treeMaterial(ctx, 'imp', U, [D.m0, D.m1, D.f0, D.f1]), clump = treeMaterial(ctx, 'imp', U, [D.f0, D.f1, 1e8, 1e9]);
  const setLod = () => { near.uLod.value.set(0, -1, D.n0, D.n1); mid.uLod.value.set(D.n0, D.n1, D.m0, D.m1); imp.uLod.value.set(D.m0, D.m1, D.f0, D.f1); clump.uLod.value.set(D.f0, D.f1, 1e8, 1e9); };

  // ---- models from the worker ----
  const models = new Array(MODELS.length).fill(null), meshes = []; let ready = 0; const atlas = new Impostors(ctx, U, models);
  const geom = (g, cap) => { const o = new THREE.InstancedBufferGeometry(), A = (n, a, s, norm) => o.setAttribute(n, new THREE.BufferAttribute(a, s, norm)); A('position', g.position, 4, true); A('aCen', g.aCen, 4, true); A('normal', g.normal, 4, true); A('uv', g.uv, 2, true); A('aMisc', g.aMisc, 4, false); o.setIndex(new THREE.BufferAttribute(g.index, 1));
    const b = new THREE.InstancedInterleavedBuffer(new Float32Array(cap * FL), FL, 1); b.setUsage(THREE.DynamicDrawUsage); o.setAttribute('iA', new THREE.InterleavedBufferAttribute(b, 4, 0)); o.setAttribute('iB', new THREE.InterleavedBufferAttribute(b, 4, 4)); o.instanceCount = 0; o.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 170); o.userData.b = b; return o; };
  function onModel({ data: { i, g } }) {
    { const m = MODELS[i]; U.uMod.value[i].set(g.cy, g.rb, m.kind || m.id === 'shrub' ? 0 : m.base, g.top); } const M = models[i] = { nearGeo: geom(g.near, NEAR_CAP), midGeo: geom(g.mid, MID_CAP), H: g.top * .97, R: g.wide * .86, near: 0, midVis: 0 };
    M.nm = new THREE.Mesh(M.nearGeo, near.mat); M.mm = new THREE.Mesh(M.midGeo, mid.mat); for (const m of [M.nm, M.mm]) { m.frustumCulled = false; m.receiveShadow = true; m.matrixAutoUpdate = false; m.visible = false; group.add(m); meshes.push(m); }
    M.mm.frustumCulled = true; M.sg = geom(g.mid, 48); M.sm = new THREE.Mesh(M.sg, mid.mat); M.sm.customDepthMaterial = mid.depth; slot(M.sm);
    M.mm.onBeforeRender = () => { M.midGeo.instanceCount = M.midVis; }; atlas.add(i); if (++ready === MODELS.length) { atlas.add(CLUMP); atlas.add(CLUMP + 1); for (const w of workers) w.terminate(); } dirty = true; for (const t of tiles.values()) scaleTile(t); }
  function slot(m) { m.frustumCulled = false; m.matrixAutoUpdate = false; m.visible = false; m.userData.cascade = null; group.add(m); ctx.services.when('lighting').then(l => l.shadowSlot?.(m)); }
  const workers = [0, 1].map(k => { const w = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }); w.onmessage = onModel; w.onerror = e => console.error('vegetation worker', e.message); w.postMessage(MODELS.map((_, i) => i).filter(i => i % 2 === k)); return w; });

  // ---- phenology ----
  const ph = new Float32Array(128); let day = -1, dirty = true;
  const season = () => { const d = env.date, n = Math.floor((Date.UTC(2026, d.getMonth(), d.getDate()) - Date.UTC(2026, 0, 0)) / 864e5); if (n === day) return; day = n; phenology(n, ph); for (let i = 0; i < 32; i++) U.uPh.value[i].fromArray(ph, i * 4); if (ready) atlas.refresh(); grass?.season(n); }; let grass = new Grass(ctx, group); season();

  // ---- tiles ----
  const tiles = new Map(), quad = new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3), qn = new THREE.BufferAttribute(new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]), 3), qi = new THREE.BufferAttribute(new Uint16Array([0, 1, 2, 0, 2, 3]), 1);
  const impGeo = (data, n, c, r) => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', quad); g.setAttribute('normal', qn); g.setIndex(qi); const b = new THREE.InstancedInterleavedBuffer(data, FL, 1); g.setAttribute('iA', new THREE.InterleavedBufferAttribute(b, 4, 0)); g.setAttribute('iB', new THREE.InterleavedBufferAttribute(b, 4, 4)); g.instanceCount = n; g.boundingSphere = new THREE.Sphere(c, r); g.userData.b = b; return g; };
  function scaleTile(t) {       // metres -> model scale once that model exists
    const { d, n, h, r, tx } = t; for (let i = 0; i < n; i++) { const k = t.mi[i], M = models[k]; if (!M || d[i * FL + 4]) continue; const s = r[i] / M.R, y = h[i] / M.H; d[i * FL + 4] = Math.min(s, y * 1.7); d[i * FL + 5] = y; } if (t.mesh) t.mesh.geometry.userData.b.needsUpdate = true; }
  // the city's famous cherry groves (x, z, radius): High Park's Hillside Gardens, Robarts Library, Trinity Bellwoods
  const GROVES = [[-6315, -120, 170], [-993, -2373, 70], [-2136, -118, 60]], inGrove = (x, z) => GROVES.some(g => (x - g[0]) ** 2 + (z - g[1]) ** 2 < g[2] * g[2]);
  function build(tx, tz, p) {
    const s = p.meta.s, X = tx * TILE, Z = tz * TILE, fh = p.fh, n0 = p.meta.n, cap = n0 + p.fp.length, d = new Float32Array(cap * FL), h = new Float32Array(cap), r = new Float32Array(cap), tax = new Uint8Array(cap), mi = new Uint8Array(cap), cell = new Uint16Array(cap); let n = 0;
    const tot = p.mix.reduce((a, b) => a + b, 0), inv = []; let c = 0; if (tot) for (let i = 0; i < 32; i++) if (p.mix[i]) inv.push([i, c += p.mix[i] / tot]);
    const put = (x, z, hh, rr, tx_, seed, ce) => { if (ctx.exclusions.has('tree', X + x, Z + z)) return; const m = pickModel(tx_, hh, seed), o = n * FL; d[o] = x; d[o + 1] = ctx.heightAt(X + x, Z + z) - .05; d[o + 2] = z; d[o + 3] = seed * 6.2832 * 7 % 6.2832; d[o + 6] = seed; d[o + 7] = tx_ + 32 * m; h[n] = hh; r[n] = rr; tax[n] = tx_; mi[n] = m; cell[n] = ce; n++; };
    for (let ce = 0, i = 0; ce < 1024; ce++) for (let k = 0; k < p.cnt[ce]; k++, i++) { const u = hash2(X + i * 3, Z + ce, 5), v = hash2(Z + i, X + ce, 9), x = (ce % 32) * 32 + (p.x[i] + .5) / s + (s === 1 ? u - .5 : 0), z = (ce >> 5) * 32 + (p.z[i] + .5) / s + (s === 1 ? v - .5 : 0), hh = p.h[i] / 2, rr = p.r[i] / 2; let t = p.sp[i];
      if (t > 31) { const cx = p.cx[ce]; t = inv.length && cx < 3 && v < .45 ? pickMix(inv, u) : pickMix(MIX[cx] || MIX[0], u); if (hh > 15 && (t === TI.cedar || t === TI.shrub || t === TI.ornamental || t === TI.cherry || t === TI.crab)) t = TI.silver; if (hh > 9 && rr < .2 * hh) t = v < .5 ? TI.spruce : TI.columnar; if (hh < 4 && rr > .5 * hh) t = TI.shrub; }
      if (hh > 2 && hh < 15 && inGrove(X + x, Z + z)) t = TI.cherry;
      put(x, z, hh, rr, t, u * .97 + .01, ce); }
    if (fh.length) for (let j = 0, q = 0; j < 128; j++) { let a = 0; for (let i = 0; i < 128; i++) { a += fh[j * 128 + i]; if (!a) continue; const f = p.fp[q++], x = i * 8 + (f & 7) + .5, z = j * 8 + (f >> 3) + .5, ce = (j >> 2) * 32 + (i >> 2), u = hash2(X + i, Z + j, 3), v = hash2(X + i, Z + j, 7), cx = p.cx[ce]; put(x, z, a * (.93 + .14 * v), Math.min(7.5, Math.max(4.4, a * .30 + .8) * (.92 + .3 * v)), pickMix(cx === 3 ? FOREST[1] : cx === 4 ? FOREST[2] : FOREST[0], u), v * .97 + .01, ce); } }
    // bucket by 32 m cell for the near search
    const start = new Uint32Array(1025), order = new Uint32Array(n); for (let i = 0; i < n; i++) start[cell[i] + 1]++; for (let i = 0; i < 1024; i++) start[i + 1] += start[i]; const w = start.slice(); for (let i = 0; i < n; i++) order[w[cell[i]]++] = i;
    let y0 = 1e9, y1 = -1e9; for (let i = 0; i < n; i++) { y0 = Math.min(y0, d[i * FL + 1]); y1 = Math.max(y1, d[i * FL + 1] + h[i]); }
    const t = { tx, tz, n, d: d.slice(0, n * FL), h, r, tax, mi, start, order, mesh: null }; if (!n) return t; t.mesh = new THREE.Mesh(impGeo(t.d, n, new THREE.Vector3(512, (y0 + y1) / 2, 512), 740 + (y1 - y0) / 2), imp.mat); scaleTile(t); const m = t.mesh; m.position.set(X, 0, Z); m.updateMatrixWorld(); m.matrixAutoUpdate = false; m.receiveShadow = true; m.castShadow = true; m.customDepthMaterial = imp.depth;
    m.onBeforeRender = () => { m.geometry.instanceCount = n; }; m.onBeforeShadow = (a, b, c_, sc) => { m.geometry.instanceCount = sc.right > 75 ? n : 0; }; group.add(m); return t;
  }
  const layer = ctx.tiles.layer({ name: 'trees', lods: [{ radius: D.imp, load: async (tx, tz, signal) => { const [p] = await Promise.all([ctx.loadPack(`data/vegetation/${tx}_${tz}.bin`, signal), ctx.terrain.load(tx, tz)]); if (!p || !p.cnt) return null; const t = build(tx, tz, p); tiles.set(tx + '_' + tz, t); dirty = true; return t; } }],
    unload: (t) => { if (tiles.get(t.tx + '_' + t.tz) === t) tiles.delete(t.tx + '_' + t.tz); if (t.mesh) { group.remove(t.mesh); t.mesh.geometry.userData.b.array = new Float32Array(0); t.mesh.geometry.dispose(); } dirty = true; } });

  // ---- far canopy clumps ----
  ctx.loadPack('data/vegetation/far.bin').then(p => { if (!p) return; const { w, hgt, x0, z0, step } = p.meta, B = 96;
    for (let bz = 0; bz < hgt; bz += B) for (let bx = 0; bx < w; bx += B) { const a = []; for (let j = bz; j < Math.min(hgt, bz + B); j++) for (let i = bx; i < Math.min(w, bx + B); i++) { const c = p.c[j * w + i] / 31, h = p.h[j * w + i] * 4 / 6; if (c < .05) continue; const u = hash2(i, j, 1), v = hash2(i, j, 2), dense = c > .5, X = (i - bx + .5) * step, Z = (j - bz + .5) * step, k = dense ? .95 : .55 + Math.min(.6, c); a.push(X + (u - .5) * 14, ctx.terrain.heightAt(x0 + (i + .5) * step, z0 + (j + .5) * step) - .5, Z + (v - .5) * 14, u * 6.28, k, h / (dense ? 11 : 9.5), v, (u < .4 ? TI.norway : u < .6 ? TI.elm : u < .8 ? TI.sugar : TI.redoak) + 32 * (dense ? CLUMP : CLUMP + 1)); }
      if (!a.length) continue; const n = a.length / FL, L = B * step / 2, m = new THREE.Mesh(impGeo(new Float32Array(a), n, new THREE.Vector3(L, 90, L), L * 1.5 + 100), clump.mat); m.position.set(x0 + bx * step, 0, z0 + bz * step); m.updateMatrixWorld(); m.matrixAutoUpdate = false; group.add(m); } });

  // ---- per frame: pick mesh trees ----
  const fr = new THREE.Frustum(), pm = new THREE.Matrix4(), last = new THREE.Matrix4(), sph = new THREE.Sphere(), O = new THREE.Vector3();
  function select() {
    const p = camera.position; pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse.copy(camera.matrixWorld).invert()); if (!dirty && pm.equals(last)) return; last.copy(pm); dirty = false; fr.setFromProjectionMatrix(pm, camera.coordinateSystem, camera.reversedDepth);
    O.set(Math.round(p.x / 256) * 256, 0, Math.round(p.z / 256) * 256); for (const M of models) if (M) M.near = M.midVis = 0; const R = D.m1 + 4;
    { const Rp = R; for (let cz = Math.floor((p.z - Rp) / 32); cz <= Math.floor((p.z + Rp) / 32); cz++) for (let cx = Math.floor((p.x - Rp) / 32); cx <= Math.floor((p.x + Rp) / 32); cx++) {
      const t = tiles.get((cx >> 5) + '_' + (cz >> 5)); if (!t || !t.n) continue; const ce = (cz & 31) * 32 + (cx & 31), X = t.tx * TILE, Z = t.tz * TILE, d = t.d;
      for (let k = t.start[ce]; k < t.start[ce + 1]; k++) { const i = t.order[k], o = i * FL, M = models[t.mi[i]]; if (!M) continue; const x = X + d[o], y = d[o + 1], z = Z + d[o + 2], dx = x - p.x, dz = z - p.z, hh = t.h[i], dy = Math.max(0, p.y - y - hh), q = Math.sqrt(dx * dx + dz * dz + dy * dy); if (q > Rp) continue;
        sph.center.set(x, y + hh * .5, z); sph.radius = Math.max(hh * .6, t.r[i] * 1.5) + 1; const vis = fr.intersectsSphere(sph), inMid = vis && q > D.n0 - 14;
        const push = (g, j) => { const a = g.userData.b.array, e = j * FL; a[e] = x - O.x; a[e + 1] = y; a[e + 2] = z - O.z; for (let c = 3; c < 8; c++) a[e + c] = d[o + c]; };
        { if (vis && q < D.n1 + 14 && M.near < NEAR_CAP) push(M.nearGeo, M.near++); if (inMid && M.midVis < MID_CAP) push(M.midGeo, M.midVis++); } } } }
    for (const M of models) if (M) { for (const [m, g, n, a] of [[M.nm, M.nearGeo, M.near, M.near], [M.mm, M.midGeo, M.midVis, M.midVis]]) { m.visible = a > 0; if (!a) continue; m.position.copy(O); m.updateMatrix(); m.matrixWorld.copy(m.matrix); g.instanceCount = n; const b = g.userData.b; b.clearUpdateRanges(); b.addUpdateRange(0, a * FL); b.needsUpdate = true; g.boundingSphere.center.set(p.x - O.x, p.y, p.z - O.z); } }
  }
  // ---- shadows near the camera: only trees whose shadow falls into the cascade. Impostors (one quad per tree) up to 75 m, whole tiles beyond. Leaf by leaf costs tens of millions of pixels a frame under a few trees, so only on high and ultra, in the sharpest one, for the trees right by the camera
  const impS = impGeo(new Float32Array(SHADOW_CAP * FL), 0, new THREE.Vector3(), 170); impS.userData.b.setUsage(THREE.DynamicDrawUsage); const impM = new THREE.Mesh(impS, imp.mat); impM.customDepthMaterial = imp.depth; slot(impM);
  const LEAFY = { high: 3, ultra: 6 };
  ctx.events.on('shadow:cascade', (c) => {
    for (const M of models) if (M?.sm.userData.cascade === c.i) M.sm.userData.cascade = null; if (impM.userData.cascade === c.i) impM.userData.cascade = null; if (c.R > 75) return; let leaves = c.R <= 26 ? LEAFY[ctx.quality.name] || 0 : 0; const L = c.L, rt = c.right, up = c.up, p = camera.position, ox = Math.round(p.x / 256) * 256, oz = Math.round(p.z / 256) * 256; for (const M of models) if (M) M.sg.instanceCount = 0; let n = 0;
    const k = c.z, gx = rt.x * c.x + up.x * c.y + L.x * k, gz = rt.z * c.x + up.z * c.y + L.z * k, reach = c.R + 4 + Math.min(90, 26 * Math.hypot(L.x, L.z) / Math.max(L.y, .1));      // centre of the cascade on the ground, and how far away a tree can still throw its shadow into it
    for (let cz = Math.floor((gz - reach) / 32); cz <= Math.floor((gz + reach) / 32); cz++) for (let cx = Math.floor((gx - reach) / 32); cx <= Math.floor((gx + reach) / 32); cx++) {
      const t = tiles.get((cx >> 5) + '_' + (cz >> 5)); if (!t || !t.n) continue; const ce = (cz & 31) * 32 + (cx & 31), X = t.tx * TILE, Z = t.tz * TILE, d = t.d;
      for (let j = t.start[ce]; j < t.start[ce + 1]; j++) { const i = t.order[j], o = i * FL, M = models[t.mi[i]]; if (!M) continue; const x = X + d[o], z = Z + d[o + 2], hh = t.h[i], y = d[o + 1] + hh * .5, r = Math.max(hh * .6, t.r[i] * 1.5) + .5;
        if (Math.abs(rt.x * x + rt.y * y + rt.z * z - c.x) > c.R + r || Math.abs(up.x * x + up.y * y + up.z * z - c.y) > c.R + r) continue; const leafy = leaves > 0 && Math.hypot(x - p.x, z - p.z) < 16, g = leafy ? M.sg : impS, m = leafy ? g.instanceCount : n; if (m >= (leafy ? 48 : SHADOW_CAP)) continue; if (leafy) leaves--; leafy ? g.instanceCount++ : n++;
        const a = g.userData.b.array, e = m * FL; a[e] = x - ox; a[e + 1] = d[o + 1]; a[e + 2] = z - oz; for (let q = 3; q < 8; q++) a[e + q] = d[o + q]; } }
    const up_ = (m, g, cnt) => { m.userData.cascade = cnt ? c.i : null; if (!cnt) return; m.position.set(ox, 0, oz); m.updateMatrix(); m.matrixWorld.copy(m.matrix); const b = g.userData.b; b.clearUpdateRanges(); b.addUpdateRange(0, cnt * FL); b.needsUpdate = true; };
    if (c.R <= 26) for (const M of models) if (M) up_(M.sm, M.sg, M.sg.instanceCount); impS.instanceCount = n; up_(impM, impS, n);
  });
  // ---- trunks to bump into ----
  const solid = new Map(); let sc = '';
  function solids() {
    const p = ctx.services.get('player')?.position || camera.position, cx = Math.floor(p.x / 32), cz = Math.floor(p.z / 32), k0 = cx + ',' + cz + ',' + tiles.size; if (k0 === sc) return; sc = k0; const want = new Set();
    for (let j = cz - 1; j <= cz + 1; j++) for (let i = cx - 1; i <= cx + 1; i++) { const t = tiles.get((i >> 5) + '_' + (j >> 5)), key = `veg:${i}_${j}`; if (!t || !t.n) continue; want.add(key); if (solid.has(key)) continue; const ce = (j & 31) * 32 + (i & 31), S = [];
      for (let k = t.start[ce]; k < t.start[ce + 1]; k++) { const q = t.order[k], m = MODELS[t.mi[q]], o = q * FL, x = t.tx * TILE + t.d[o], y = t.d[o + 1], z = t.tz * TILE + t.d[o + 2]; if (m.id === 'shrub') continue; const r = Math.max(.08, m.trunk * t.r[q] / m.R * 1.15), poly = []; for (let a = 0; a < 6; a++) poly.push([x + Math.cos(a * 1.047) * r, z + Math.sin(a * 1.047) * r]); S.push({ poly, y0: y - .5, y1: y + Math.min(4, t.h[q] * .5) }); } solid.set(key, 1); if (S.length) ctx.collision.addSolids(key, S); }
    for (const k of solid.keys()) if (!want.has(k)) { ctx.collision.removeKey(k); solid.delete(k); }
  }
  ctx.services.provide('trees', { taxa: TAXA.map(t => t.name), refresh: () => atlas.refresh(), near(x, z, r) { const out = []; for (let j = Math.floor((z - r) / 32); j <= Math.floor((z + r) / 32); j++) for (let i = Math.floor((x - r) / 32); i <= Math.floor((x + r) / 32); i++) { const t = tiles.get((i >> 5) + '_' + (j >> 5)); if (!t || !t.n) continue; const ce = (j & 31) * 32 + (i & 31); for (let k = t.start[ce]; k < t.start[ce + 1]; k++) { const q = t.order[k], X = t.tx * TILE + t.d[q * FL], Z = t.tz * TILE + t.d[q * FL + 2]; if (Math.hypot(X - x, Z - z) <= r) out.push({ x: X, y: t.d[q * FL + 1], z: Z, h: t.h[q], r: t.r[q], taxon: TAXA[t.tax[q]].name }); } } return out; } });
  ctx.events.on('quality', q => { dist(q); setLod(); grass.setup(q); dirty = true; });
  const size = new THREE.Vector2();
  return { get busy() { return ready < MODELS.length || atlas.queue.length > 0; }, atlas, tiles, grass,
    update() { season(); ctx.renderer.getDrawingBufferSize(size); U.uResY.value = size.y; if (atlas.queue.length) atlas.step(2); select(); solids(); grass.update(camera.position); } };
}
