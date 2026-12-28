/* GROUND. LOD0 (< ~650 m): surveyed curb-level partition of every surface, draped on the terrain, one uber material. LOD1 (< ~2.4 km): simplified partition, same material. Beyond: three instanced draw calls of
   terrain patches coloured by a Sentinel-2 composite sharpened with the class raster. Service 'ground': classAt(x,z), surfaceY(x,z), nameOf(code). */
import * as THREE from 'three';
import { TILE, inRange, RANGE } from '../../core/util.js';
import { patch, LAYERS } from './shader.js';
import { createFar } from './far.js';
import { RangeMesh } from '../../core/ranges.js';
import { barTop } from './bars.js';
export const order = 10;
const NAMES = ['water', 'road', 'road', 'lane', 'service', 'driveway', 'parking', 'parking', 'sidewalk', 'paving', 'curb', 'median', 'plaza', 'grass', 'grass', 'pitch', 'court', 'sand', 'dirt', 'gravel', 'ballast', 'woods', 'path', 'gravel', 'road', 'crosswalk', 'bike', 'sidewalk', 'garden', 'platform', 'wood', 'rail', 'ballast', 'rubber', 'rock', 'runway', 'track', 'rubber', 'sidewalk', 'curb'];
/** flat colours of a simple area (core/area.js), one per surface class above */
const FLAT = [0x7fa3b5, 0x5c6064, 0x5c6064, 0x6a6d70, 0x6a6d70, 0x7d7f80, 0x6a6d70, 0x6a6d70, 0xb9b7b0, 0xb9b7b0, 0xcfcdc6, 0xb9b7b0, 0xc6c1b5, 0x93a878, 0x93a878, 0x93a878, 0x93a878, 0xcdbf9d, 0xa39478, 0xa39f94, 0x8f8a80, 0x7f9668, 0xbdb7a8, 0xa39f94, 0x5c6064, 0xd6d6d2, 0x6c8a74, 0xb9b7b0, 0x86a06c, 0xc6c1b5, 0xa58d70, 0x6f7072, 0x8f8a80, 0x6c8a74, 0x9a958a, 0x5c6064, 0x9b7b68, 0x6c8a74, 0xb9b7b0, 0xc2c0b9];
const SLOTS = 32, ROWS = 12;       // reference-parameter atlas: 32 tiles x 3072 references
export default async function create(ctx) {
  const { renderer, quality } = ctx, uni = { gA: { value: null }, gN: { value: null }, gW: { value: null }, gP: { value: null }, gFar: { value: null }, gFarT: { value: new THREE.Vector4(0, 0, 1, 1) }, gSeason: { value: new THREE.Vector4() }, gNear: { value: 1 } };
  const prm = new THREE.DataTexture(new Float32Array(1024 * SLOTS * (ctx.area.simple ? 1 : ROWS) * 4), 1024, SLOTS * (ctx.area.simple ? 1 : ROWS), THREE.RGBAFormat, THREE.FloatType); prm.needsUpdate = true; renderer.initTexture(prm); uni.gP.value = prm;
  const px = (quality.textures || 1024) >= 1024 ? 1024 : 512, have = new Set(await ctx.loadJSON('data/ground/index.json') || []);
  const flat = ctx.area.simple ? FLAT.map(c => { const q = new THREE.Color(c); return [q.r * 255, q.g * 255, q.b * 255]; }) : null;
  const texP = flat ? null : new Promise((res, rej) => { const w = new Worker(new URL('./tex.worker.js', import.meta.url), { type: 'module' }); w.onerror = rej; w.onmessage = (e) => { res(e.data); w.terminate(); }; w.postMessage({ base: ctx.url('textures/pbr/'), names: LAYERS, n: px }); });
  const far = await createFar(ctx, uni); let ready, texReady = new Promise(r => { ready = r; });
  const arr = (d) => { const t = new THREE.DataArrayTexture(d, px, px, LAYERS.length); t.format = THREE.RGBAFormat; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy()); t.needsUpdate = true; t.onUpdate = () => { t.image.data = null; }; return t; };
  if (flat) ready(); else texP.then(tx => {
  uni.gA.value = arr(tx.A); uni.gN.value = arr(tx.N); uni.gA.value.onUpdate = uni.gN.value.onUpdate = null;
  const W = new THREE.DataTexture(tx.W, 512, 512, THREE.RGBAFormat); W.wrapS = W.wrapT = THREE.RepeatWrapping; W.minFilter = THREE.LinearMipmapLinearFilter; W.magFilter = THREE.LinearFilter; W.generateMipmaps = true; W.anisotropy = 4; W.needsUpdate = true; uni.gW.value = W; ready(); }).catch(e => { console.error('ground textures', e); ready(); });
  const mat = new THREE.MeshStandardMaterial(flat ? { roughness: .95, vertexColors: true } : { roughness: 1, metalness: 1 }); mat.name = 'ground'; if (!flat) patch(mat, uni); ctx.materials.register(mat);
  if (!flat) { const all = mat.onBeforeCompile; mat.onBeforeCompile = (s, r) => { all(s, r); s.fragmentShader = s.fragmentShader.replace(/(float wt=[^;]*,sn=uTs\[2\]\.y\*1\.000);/, '$1; wt=max(wt,min(1.,sn*1.4)*(1.-G.snow)*.8);').replace(/(tsSnowA=smoothstep\([^;]*);/, '$1; tsSnowA*=clamp(G.snow+(fine-.5)*2.*G.snow*(1.-G.snow),0.,1.);'); }; }     // the lighting module's snow, thinned where streets are ploughed and salted; the melt leaves them wet
  // --- worker pool
  const jobs = new Map(); let jid = 0; const pool = [0, 1].map(() => { const w = new Worker(new URL('./mesh.worker.js', import.meta.url), { type: 'module' }); w.onmessage = (e) => { const j = jobs.get(e.data.id); jobs.delete(e.data.id); e.data.error ? j.rej(new Error(e.data.error)) : j.res(e.data); w.free = true; pump(); }; w.free = true; w.onerror = (e) => console.error('ground worker', e.message); return w; });
  const pend = [], pump = () => { while (pend.length) { const w = pool.find(q => q.free); if (!w) return; const p = ctx.camera.position, d = (j) => Math.hypot((j.msg.tx + .5) * TILE - p.x, (j.msg.tz + .5) * TILE - p.z) + j.msg.lod * 3000; let b = 0; for (let i = 1; i < pend.length; i++) if (d(pend[i]) < d(pend[b])) b = i; const j = pend.splice(b, 1)[0]; w.free = false; w.postMessage(j.msg, j.tr); } };
  const free = Array.from({ length: SLOTS }, (_, i) => i), live = new Map(), group = new THREE.Group(); group.name = 'ground'; ctx.scene.add(group);
  const excl = (tx, tz) => { const o = [], x = tx * TILE, z = tz * TILE; for (const e of ctx.exclusions.list) if (e.kinds.includes('ground') && e.bb[0] < x + TILE && e.bb[2] > x && e.bb[1] < z + TILE && e.bb[3] > z) o.push(e.poly); return o; };
  const load = async (tx, tz, signal, lod) => {
    const k = tx + '_' + tz; if (!have.has(k)) return null; const [pack, T] = await Promise.all([ctx.loadPack(`data/ground/${lod ? 'l1/' : ''}${k}.bin`, signal), ctx.terrain.load(tx, tz)]); if (!pack || !T) return null;
    if (pack.px) { const k_ = pack.pskip = new Uint8Array(pack.px.length); for (let i = 0; i < k_.length; i++) k_[i] = ctx.exclusions.has('tree', tx * TILE + pack.px[i] / 32, tz * TILE + pack.pz[i] / 32) ? 1 : 0; }     // no pit where a landmark removed the tree
    const slot = lod || flat ? -1 : free.pop() ?? -1, id = ++jid, h = T.h.slice(); const r = await new Promise((res, rej) => { jobs.set(id, { res, rej }); pend.push({ msg: { id, pack, tx, tz, lod, terrain: { n: T.n, step: T.step, h, w: T.w }, refBase: Math.max(0, slot) * ROWS * 256, excl: excl(tx, tz), flat: !!flat }, tr: [pack.lc.buffer, h.buffer] }); pump(); }); await texReady;
    if (r.prm && slot >= 0) { const n = Math.min(ROWS, Math.ceil(r.prm.length / 4096)), d = new Float32Array(4096 * n); d.set(r.prm.subarray(0, d.length)); const t = new THREE.DataTexture(d, 1024, n, THREE.RGBAFormat, THREE.FloatType); t.needsUpdate = true; renderer.copyTextureToTexture(t, prm, null, new THREE.Vector2(0, slot * ROWS)); t.dispose(); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(r.pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(r.nrm, 4, true)); g.setAttribute('aST', new THREE.BufferAttribute(r.sta, 2)); g.setAttribute('aMat', new THREE.BufferAttribute(r.mat, 1)); if (flat) { const c = new Uint8Array(r.mat.length * 3); for (let i = 0; i < r.mat.length; i++) c.set(flat[r.mat[i] & 255] || flat[8], i * 3); g.setAttribute('color', new THREE.BufferAttribute(c, 3, true)); } g.setIndex(new THREE.BufferAttribute(r.draw, 1)); /* r.idx stays sorted by 8 m cell for the queries */
        const m = new RangeMesh(ctx, g, mat).cells(r.cells, tx * TILE, tz * TILE, { shadow: false }); if (r.thin) m.cells(r.thin, tx * TILE, tz * TILE, { shadow: false, thin: 330 * 1.155 }); /* metres, at the usual angle of view */ m.name = `ground ${k} l${lod}`; m.position.set(tx * TILE, 0, tz * TILE); m.updateMatrixWorld(); m.matrixAutoUpdate = false; m.receiveShadow = true; m.castShadow = false; if (flat) m.renderOrder = 5; /* after the buildings: most of the ground behind them is then never shaded */ group.add(m);
    const e = { k, m, slot, lod, q: lod ? null : r }; live.set(k + ':' + lod, e); far.hide(k, 1); return e;
  };
  ctx.tiles.layer({ name: 'ground', priority: -400, lods: [{ radius: 520, load }, { radius: 2300, load }], unload: (e) => { group.remove(e.m); e.m.dispose(); if (e.slot >= 0) free.push(e.slot); live.delete(e.k + ':' + e.lod); far.hide(e.k, -1); } });
  // --- queries
  const out = { y: 0, c: -1 }; const query = (x, z) => {
    const tx = Math.floor(x / TILE), tz = Math.floor(z / TILE), e = live.get(tx + '_' + tz + ':0'); out.c = -1; if (!e) return false; const { pos, idx, cs, mat: M } = e.q, a = x - tx * TILE, b = z - tz * TILE, c = Math.min(127, a >> 3) + 128 * Math.min(127, b >> 3); let y = -1e9;
    for (let i = cs[c] * 3, n = cs[c + 1] * 3; i < n; i += 3) { const A = idx[i] * 3, B = idx[i + 1] * 3, C = idx[i + 2] * 3, ax = pos[A], az = pos[A + 2], px = pos[B] - ax, pz = pos[B + 2] - az, qx = pos[C] - ax, qz = pos[C + 2] - az, d = px * qz - qx * pz; if (d < 1e-6 && d > -1e-6) continue; const rx = a - ax, rz = b - az, u = (rx * qz - qx * rz) / d, v = (px * rz - rx * pz) / d; if (u < -1e-3 || v < -1e-3 || u + v > 1.002) continue; const h = pos[A + 1] + u * (pos[B + 1] - pos[A + 1]) + v * (pos[C + 1] - pos[A + 1]); if (h > y) { y = h; out.c = M[idx[i]] & 255; } }
    y = barTop(e.q, c, a, b, y);
    out.y = y; return out.c >= 0;
  };
  ctx.services.provide('ground', { classAt: (x, z) => query(x, z) ? NAMES[out.c] : far.water(x, z) ? 'water' : 'grass', codeAt: (x, z) => query(x, z) ? out.c : -1, surfaceY: (x, z) => query(x, z) ? out.y + 1e-5 /* cars take 'exactly the terrain height' for 'no detailed ground here yet' */ : ctx.heightAt(x, z), nameOf: (c) => NAMES[c], material: mat });
  const season = () => { const m = ctx.env.date.getMonth() + ctx.env.date.getDate() / 31, g = (a, b, c, d) => Math.max(0, Math.min(1, (m - a) / (b - a))) * Math.max(0, Math.min(1, (d - m) / (d - c))); const w = m < 3 ? 1 - Math.max(0, m - 2.3) : m > 10.5 ? Math.min(1, m - 10.5) : 0; uni.gSeason.value.set(Math.max(w * .75, .12 + .22 * g(6, 7.5, 8, 9.5)), g(8.8, 9.8, 10.6, 11.6), w, 0); };
  season(); let f = 0; return { get busy() { return jobs.size > 0; }, update() { if (f++ % 60 === 0) season(); far.update(); } };
}
