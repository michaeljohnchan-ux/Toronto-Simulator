/* STRUCTURES: elevated roads, bridges, all heavy rail (ballast, ties, rails), underpass walls and lids, stairs, platforms, piers, highway guide signs.
   Data: pipeline/build_structures.py -> public/data/structures. Deck heights equal roads() y. Heavy rail and open subway: ballast = roads() y + 0.16 m (deckAt returns it, on the ground too), rail head = ballast + 0.18 m. Street-deck tram rail = deck + 0.03 m.
   ctx.services.get('structures'): deckAt(x, z, yRef?) -> y | null   highest deck not above yRef + 2 m, for tiles within about 2.5 km of the camera. */
import * as THREE from 'three';
import { materials, signTexture } from './materials.js';
import { Decks } from './decks.js';
import { RangeMesh } from '../../core/ranges.js';
const TILE = 1024;
export const order = 30;
export default async function create(ctx) {
  const { scene, collision } = ctx, M = materials(ctx), decks = new Decks(), group = new THREE.Group(), worker = new Worker(new URL('./build.worker.js', import.meta.url), { type: 'module' }), jobs = new Map(); let jid = 0; group.name = 'structures'; scene.add(group);
  worker.onmessage = ({ data }) => { const j = jobs.get(data.id); jobs.delete(data.id); data.err ? j[1](new Error(data.err)) : j[0](data.out); }; worker.onerror = (e) => console.error('structures worker', e.message);
  const run = (m) => new Promise((a, b) => { jobs.set(++jid, [a, b]); worker.postMessage({ ...m, id: jid }); });
  const geo = (o) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(o.p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(o.no, 4, true)); g.setAttribute('uv', new THREE.BufferAttribute(o.uv, 2)); g.setAttribute('color', new THREE.BufferAttribute(o.c, 4, true)); g.setIndex(new THREE.BufferAttribute(o.i, 1)); if (!o.cells) g.computeBoundingSphere(); return g; };
  const meshes = (out, ox, oz, cast) => { const G = new THREE.Group(); G.position.set(ox, 0, oz); for (const k of ['conc', 'road', 'ball', 'plain']) if (out[k]) { const c = out[k].cells, m = c ? new RangeMesh(ctx, geo(out[k]), M[k]) : new THREE.Mesh(geo(out[k]), M[k]); m.castShadow = cast && k !== 'ball'; m.receiveShadow = true; m.name = 'st-' + k; if (c) m.cells(c, ox, oz); G.add(m); } G.updateMatrixWorld(true); return G; };
  const drop = (G) => { group.remove(G); G.traverse(m => { if (m.geometry) { m.rangeMesh ? m.dispose() : m.geometry.dispose(); if (m.userData.own) { m.material.map.dispose(); m.material.dispose(); } } }); };
  const world = (S, ox, oz) => { for (const s of S) for (const q of s.poly) { q[0] += ox; q[1] += oz; } return S; };
  const have = new Set(), refs = new Map(); let farBlocks = null, farDirty = true;
  // railway trenches: the ground mesh leaves these out, walls and ballast are ours
  for (const poly of await ctx.loadJSON('data/structures/trenches.json') || []) ctx.exclusions.add({ poly, kinds: ['ground'], id: 'structures' });
  // ---- far silhouettes
  const far = await ctx.loadPack('data/structures/far.bin').catch(() => null); if (!far?.n) { console.warn('structures: no data'); return {}; } for (const t of far.meta.tiles) have.add(t.join('_'));
  run({ type: 'far', pack: far }).then(bl => { farBlocks = bl.filter(b => b.g).map(b => { const m = new THREE.Mesh(geo(b.g), M.far), full = b.g.i; m.position.set(b.bx * 4096, 0, b.bz * 4096); m.updateMatrixWorld(true); m.receiveShadow = true; group.add(m); return { m, full: full.slice(), tag: b.tag, key: null }; }); farDirty = true; }).catch(e => console.error('structures far', e));
  const cullFar = () => { farDirty = false; for (const b of farBlocks) { let key = ''; for (const t of refs.keys()) { const [x, z] = t.split('_'); if (Math.floor(x / 4) * 4096 === b.m.position.x && Math.floor(z / 4) * 4096 === b.m.position.z) key += t + ','; } if (key === b.key) continue; b.key = key; const ix = b.m.geometry.index; let n = 0; for (const [tx, tz, a, c] of b.tag) if (!refs.has(tx + '_' + tz)) { ix.array.set(b.full.subarray(a, c), n); n += c - a; } ix.needsUpdate = true; b.m.geometry.setDrawRange(0, n); b.m.visible = n > 0; } };
  // copies: the index buffer above is rewritten in place
  // ---- near tiles
  const signs = (G, p) => { const S = p.meta.signs; if (!S?.length || !p.gx) return; const { t, cols, rows } = signTexture(ctx, S), pos = [], nor = [], uv = [], ix = [];
    S.forEach((s, i) => { const x = p.gx[i] / 50 - 128, z = p.gz[i] / 50 - 128, y = p.gy[i] / 100, a = p.ga[i] / 32767 * Math.PI, tx = Math.cos(a), tz = Math.sin(a), nx = -tz, nz = tx, c = p.gw[i] / 10 - 2.6, u = i % cols / cols, v = 1 - (Math.floor(i / cols) + 1) / rows, b = pos.length / 3; for (const [q, h, U, V] of [[-2.7, 5.5, 0, 0], [2.7, 5.5, 1, 0], [2.7, 8.2, 1, 1], [-2.7, 8.2, 0, 1]]) { pos.push(x + nx * (c + q) - tx * .45, y + h, z + nz * (c + q) - tz * .45); nor.push(-tx, 0, -tz); uv.push(u + U / cols, v + V / rows); } ix.push(b, b + 1, b + 2, b, b + 2, b + 3); });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix);
    const m = new THREE.Mesh(g, ctx.materials.register(new THREE.MeshStandardMaterial({ map: t, roughness: .5, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: .12, side: THREE.DoubleSide }), { snow: false })); m.userData.own = true; m.castShadow = true; G.add(m); m.updateMatrixWorld(true); };
  const load = (full) => async (tx, tz, signal) => {
    const k = tx + '_' + tz; if (!have.has(k)) return null; const p = await ctx.loadPack(`data/structures/${k}.bin`, signal); if (!p) return null;
    const out = await run({ type: 'tile', pack: p, full, ox: tx * TILE, oz: tz * TILE }), ox = tx * TILE, oz = tz * TILE, G = meshes(out, ox, oz, full), key = 'st:' + k + (full ? ':n' : ':m'); if (full && !ctx.area?.simple) signs(G, p); group.add(G);
    if (!refs.get(k)) { decks.add(tx, tz, p); refs.set(k, 1); } else refs.set(k, refs.get(k) + 1); farDirty = true; const h = { G, key, k, tx, tz };
    if (full) { if (out.solids?.length) collision.addSolids(key, world(out.solids, ox, oz)); if (out.lights.length) { const L = out.lights; for (let i = 0; i < L.length; i += 8) { L[i] += ox; L[i + 2] += oz; for (let c = 3; c < 6; c++) L[i + c] = L[i + c]; } ctx.services.when('lighting').then(l => { if (!h.dead) l.addLights?.(key, L); }); } }
    return h;
  };
  ctx.tiles.layer({ name: 'structures', lods: [{ radius: 560, load: load(true) }, { radius: 2400, load: load(false) }], unload: (h) => { h.dead = true; drop(h.G); collision.removeKey(h.key); ctx.services.get('lighting')?.removeKey?.(h.key); const n = refs.get(h.k) - 1; if (n > 0) refs.set(h.k, n); else { refs.delete(h.k); decks.remove(h.tx, h.tz); } farDirty = true; } });
  ctx.services.provide('structures', { deckAt: (x, z, y) => decks.deckAt(x, z, y), decks });
  // ---- bespoke bridges
  const sp = [], S = await ctx.loadPack('data/structures/special.bin').catch(() => null); if (S?.n) { let o = 0; for (let i = 0; i < S.n.length; i++) { const n = S.n[i], a = o, b = o += n, m = a + (n >> 1); sp.push({ x: S.x[m], z: S.z[m], G: null, busy: false, pack: { meta: { kind: S.k[i], ox: S.x[m], oz: S.z[m] }, x: S.x.slice(a, b), y: S.y.slice(a, b), z: S.z.slice(a, b), w: S.w.slice(a, b), g: S.g.slice(a, b) } }); } }
  const api = { busy: true, update() {
    if (farBlocks && farDirty) cullFar(); const c = ctx.camera.position; let wait = !farBlocks; if (farBlocks) for (const b of farBlocks) { const g = b.m.geometry.boundingSphere, q = b.m.position; b.m.visible = b.m.geometry.drawRange.count > 0 && Math.hypot(q.x + g.center.x - c.x, q.z + g.center.z - c.z) < 13000 * ctx.quality.viewScale + g.radius; }
    for (const s of sp) { const d = Math.hypot(c.x - s.x, c.z - s.z), want = d < 7000 * ctx.quality.viewScale; if (s.busy) wait = true; if (want && !s.G && !s.busy) { s.busy = wait = true; run({ type: 'special', pack: s.pack }).then(o => { s.G = meshes(o, s.x, s.z, true); group.add(s.G); s.busy = false; if (o.lights.length) { const L = o.lights; for (let i = 0; i < L.length; i += 8) { L[i] += s.x; L[i + 2] += s.z; } ctx.services.when('lighting').then(l => l.addLights?.('st:sp' + s.x, L)); } }).catch(e => { console.error('structures bridge', s.pack.meta.kind, e); s.busy = false; s.G = new THREE.Group(); }); } if (s.G) s.G.visible = want; }
    api.busy = wait;
  } };
  return api;
}
