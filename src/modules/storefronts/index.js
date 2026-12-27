import * as THREE from 'three';
import { TILE, inRange } from '../../core/util.js';
import { design, layout, hash, F, T, LANG } from './types.js';
import { REG, STATIC_LAYERS } from './draw.js';
import { signMaterial, trimMaterial, windowMaterial } from './materials.js';
import { PROUD, frontSolids } from './geo.js';
import { createPlaces } from './places.js';
import { SHOPS, OPEN, claims, slot } from '../shops/list.js';
/* STOREFRONTS & SIGNAGE. Data: pipeline/build_storefronts.py. One instanced draw for every sign, plate, post and billboard, one for every glazed front (interiors are
   traced in the shader), and one merged mesh per 128 m chunk within 150 m for the relief (pilasters, awnings, patios). Faces are drawn by worker.js into a tiered atlas.
   Services: places {search, near, all, streets}, storefronts {near(x,z,r) -> [{x,z,nx,nz,w,type,name,open,close,patio,walk,dx,dw,rec,shop}]: dx = metres from the middle of the front to the middle of its door along (nz, -nx), 99 = no door; dw its width, rec how far it is set back; shop = one that can be walked into} */
export const order = 46;
const CH = 128, R1 = 150, R2 = 500, col = (h) => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; }, pk = (h) => parseInt(h.slice(1), 16);
export default async function create(ctx) {
  const { renderer, env } = ctx, gl = renderer.getContext(), hi = ctx.quality.textures >= 1024 && ctx.quality.name !== 'medium', S = hi ? 2048 : 1024, S2 = ctx.quality.textures >= 1024 ? 1024 : 512, q = S / 2048;
  createPlaces(ctx).then(p => p && ctx.services.provide('places', p)).catch(e => console.error('places', e));
  // ---- texture arrays; levels are uploaded cell by cell, so nothing ever regenerates mip chains
  const arr = (s, n) => { const t = new THREE.DataArrayTexture(null, s, s, n); t.colorSpace = THREE.SRGBColorSpace; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy()); t.source.dataReady = false; t.needsUpdate = true; renderer.initTexture(t); const g = renderer.properties.get(t).__webglTexture; renderer.state.bindTexture(gl.TEXTURE_2D_ARRAY, g); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAX_LEVEL, 4); return t; };
  const atlas = arr(S, 6), sheets = arr(S2, STATIC_LAYERS);
  const bindUp = (tex) => { renderer.state.activeTexture(gl.TEXTURE0); renderer.state.bindTexture(gl.TEXTURE_2D_ARRAY, renderer.properties.get(tex).__webglTexture); gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER, null); for (const [k, v] of [[gl.UNPACK_FLIP_Y_WEBGL, false], [gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false], [gl.UNPACK_ALIGNMENT, 1], [gl.UNPACK_ROW_LENGTH, 0], [gl.UNPACK_SKIP_PIXELS, 0], [gl.UNPACK_SKIP_ROWS, 0], [gl.UNPACK_IMAGE_HEIGHT, 0], [gl.UNPACK_SKIP_IMAGES, 0]]) renderer.state.pixelStorei(k, v); };
  const upload = (tex, x, y, z, w, h, px) => { bindUp(tex); let o = 0; for (let l = 0; l < 5; l++) { const a = Math.max(1, w >> l), b = Math.max(1, h >> l), n = a * b * 4; gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, l, x >> l, y >> l, z, a, b, 1, gl.RGBA, gl.UNSIGNED_BYTE, px.subarray(o, o + n)); o += n; } renderer.state.unbindTexture(); };
  // tiers: [cell w, h, layers]
  const TIER = { xl: [1024 * q, 128 * q, [0]], m: [512 * q, 64 * q, [1, 2, 3]], b: [256 * q, 256 * q, [4]], f: [128 * q, 16 * q, [5]] };
  for (const k in TIER) { const [w, h, L] = TIER[k], free = []; for (const z of L) for (let y = 0; y + h <= S; y += h) for (let x = 0; x + w <= S; x += w) free.push([x, y, z]); TIER[k] = { k, w, h, free: free.reverse(), map: new Map() }; }
  const base = ctx.url('data/storefronts/fonts/'), W1 = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }), W2 = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }); W1.postMessage({ t: 'init', fonts: base });
  const pend = new Map(), ups = [], want = []; let ids = 0, sheetsLeft = STATIC_LAYERS, dirty = true, geoJobs = 0;
  W1.onmessage = ({ data: m }) => ups.push(m); W1.onerror = (e) => { console.error('storefronts worker', e.message); sheetsLeft = 0; pend.clear(); };
  for (let i = 0; i < STATIC_LAYERS; i++) W1.postMessage({ t: 'sheet', layer: i, size: S2 });
  const uHour = { value: 12 }, U = { uHour, uIn: { value: null }, uCut: { value: null }, uHasIn: { value: 0 } }, blank = arr(4, 1); U.uIn.value = U.uCut.value = blank;
  const mats = { sign: signMaterial(ctx, atlas, sheets, uHour), trim: trimMaterial(ctx), win: windowMaterial(ctx, sheets, U) }, group = new THREE.Group(); group.name = 'storefronts'; ctx.scene.add(group);
  // baked interiors (pipeline/build_storefront_interiors.py): room faces, and cut-outs for the window display and the middle of the room. sqrt-encoded; one 2:1 cell per shop kind
  const rooms = async (file, w) => {
    const bm = await createImageBitmap(await (await fetch(ctx.url('data/storefronts/' + file))).blob(), { premultiplyAlpha: 'premultiply', colorSpaceConversion: 'none', resizeWidth: w * 2, resizeHeight: w * 3, resizeQuality: 'high' }), t = new THREE.DataArrayTexture(null, w, w / 2, 12);
    t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.source.dataReady = false; t.needsUpdate = true; renderer.initTexture(t); const c = new OffscreenCanvas(w, w / 2), x = c.getContext('2d', { willReadFrequently: true });
    for (let i = 0; i < 12; i++) { x.clearRect(0, 0, w, w / 2); x.drawImage(bm, -(i % 2) * w, -(i >> 1) * w / 2); const cell = await createImageBitmap(c, { premultiplyAlpha: 'premultiply', colorSpaceConversion: 'none' }); bindUp(t); gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i, w, w / 2, 1, gl.RGBA, gl.UNSIGNED_BYTE, cell); if (i === 11) gl.generateMipmap(gl.TEXTURE_2D_ARRAY); renderer.state.unbindTexture(); cell.close(); }
    bm.close(); return t;
  };
  Promise.all([rooms('interiors.jpg', hi ? 1024 : 512), rooms('cutouts.webp', hi ? 1024 : 512)]).then(([a, b]) => { U.uIn.value = a; U.uCut.value = b; U.uHasIn.value = 1; }).catch(e => console.warn('storefront interiors', e.message));
  // ---- instanced pools
  const pool = (geo, names, mat, cap) => { const g = new THREE.InstancedBufferGeometry(); g.index = geo.index; for (const k of ['position', 'normal']) g.setAttribute(k, geo.attributes[k]); g.setAttribute('uv', geo.attributes.uv); for (const n of names) g.setAttribute(n, new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4).setUsage(THREE.DynamicDrawUsage)); g.instanceCount = 0; const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.receiveShadow = true; group.add(m); return { m, g, cap, n: 0, a: names.map(n => g.attributes[n]) }; };
  const box = new THREE.BoxGeometry(1, 1, 1); box.translate(0, .5, .5); const pl = new THREE.PlaneGeometry(1, 1); pl.translate(0, .5, 0);
  const signs = pool(box, ['aA', 'aB', 'aC', 'aD', 'aE'], mats.sign, 9000), wins = pool(pl, ['wA', 'wB', 'wC', 'wD', 'wE', 'wF'], mats.win, 4000);
  // ---- data
  const chunks = new Map(), ck = (x, z) => Math.floor(x / CH) + '_' + Math.floor(z / CH), chunk = (k, tile) => { let c = chunks.get(k); if (!c) { const [a, b] = k.split('_').map(Number); chunks.set(k, c = { k, cx: (a + .5) * CH, cz: (b + .5) * CH, shops: [], signs: [], mesh: null, state: 0, tiles: new Set() }); } c.tiles.add(tile); return c; };
  const ang = (a) => a / 65536 * Math.PI * 2;
  async function load(tx, tz) {
    if (!inRange(tx, tz)) return null; const [p] = await Promise.all([ctx.loadPack(`data/storefronts/${tx}_${tz}.bin`), ctx.terrain.load(tx, tz)]); if (!p) return { key: tx + '_' + tz, cs: [] };
    const key = tx + '_' + tz, ox = tx * TILE, oz = tz * TILE, N = p.meta.names, nm = (i) => i === 65535 ? '' : N[i], cs = new Set(), H = ctx.heightAt, X = ctx.exclusions, add = (x, z, o) => { const c = chunk(ck(x, z), key); o.tile = key; cs.add(c); return c; };
    const n = p.x?.length || 0; for (let i = 0; i < n; i++) { const x = p.x[i] / 60 + ox, z = p.z[i] / 60 + oz; if (X.has('sign', x, z) || claims(x, z)) continue; const a = ang(p.dir[i]), nx = Math.cos(a), nz = Math.sin(a), w = p.w[i] / 100, f = (s, o) => H(x + nz * s + nx * o, z - nx * s + nz * o); const y = Math.min(f(-w / 2, .6), f(0, .6), f(w / 2, .6)) + .02;
      const s = { x: x + nx * PROUD, y, z: z + nz * PROUD, a, nx, nz, w, h: p.h[i] / 10, type: p.type[i], flags: p.flags[i], walk: p.walk[i] / 10, name: nm(p.name[i]), sign: p.sg && p.sg[i] !== 65535 ? p.meta.signs[p.sg[i]] : undefined, lang: p.lang[i], seed: (p.x[i] * 7919 ^ p.z[i] * 104729) | 0 }; s.d = design(s); s.l = layout(s, s.d); add(x, z, s).shops.push(s); }
    for (const q of SHOPS) if (!q.own && Math.floor(q.x / TILE) === tx && Math.floor(q.z / TILE) === tz) { const s = slot(q, H); s.d = design(s); s.l = layout(s, s.d); add(q.x, q.z, s).shops.push(s); }
    const S0 = (x, z, o) => add(x, z, o).signs.push(o);
    for (let i = 0; i < (p.px?.length || 0); i++) { const x = p.px[i] / 60 + ox, z = p.pz[i] / 60 + oz; if (X.has('sign', x, z)) continue; S0(x, z, { k: 'post', x, z, y: H(x, z), a: ang(p.pa[i]), b: ang(p.pb[i]), na: nm(p.na[i]), nb: nm(p.nb[i]), modern: !!(p.pf[i] & 1), sig: !!(p.pf[i] & 2), lang: p.pf[i] >> 2, tab: nm(p.ph[i]), seed: (x * 31 + z * 17) | 0 }); }
    for (let i = 0; i < (p.rx?.length || 0); i++) { const x = p.rx[i] / 60 + ox, z = p.rz[i] / 60 + oz; if (!X.has('sign', x, z)) S0(x, z, { k: 'reg', x, z, y: H(x, z), a: ang(p.rd[i]), t: p.rt[i], v: p.rv[i] }); }
    for (let i = 0; i < (p.gx?.length || 0); i++) { const x = p.gx[i] / 60 + ox, z = p.gz[i] / 60 + oz; S0(x, z, { k: 'graf', x, z, y: H(x, z), a: ang(p.gd[i]), w: p.gw[i] / 40, h: p.gh[i] / 40, s: p.gs[i] }); }
    for (let i = 0; i < (p.bx?.length || 0); i++) { const x = p.bx[i] / 60 + ox, z = p.bz[i] / 60 + oz; if (X.has('sign', x, z) || Math.hypot(x - 491, z + 1513) < 150) continue; S0(x, z, { k: 'bill', x, z, y: H(x, z), a: ang(p.bd[i]), w: p.bw[i] / 10, h: p.bh[i] / 10, up: p.by[i] / 20, t: p.bt[i], s: hash(x | 0, z | 0) * 16 | 0 }); }
    const h = { key, cs: [...cs] }; alive.add(h); wall(h); dirty = true; for (const c of cs) if (c.state === 2) c.state = 3; return h;
  }
  // the fronts are solid: glass and pilasters stand 0.3 m and more in front of the building's own wall
  const alive = new Set(), wall = (h) => { const k = 'sf:' + h.key, o = []; for (const c of h.cs) for (const s of c.shops) if (s.tile === h.key) o.push(...frontSolids(s, s.l, summer)); ctx.collision.removeKey(k); ctx.collision.addSolids(k, o); };
  const layer = ctx.tiles.layer({ name: 'storefronts', lods: [{ radius: R2, load }], unload(h) { alive.delete(h); ctx.collision.removeKey('sf:' + h.key); for (const c of h.cs) { c.tiles.delete(h.key); c.shops = c.shops.filter(s => s.tile !== h.key); c.signs = c.signs.filter(s => s.tile !== h.key); if (!c.tiles.size) { drop(c); chunks.delete(c.k); } } dirty = true; } });
  const drop = (c) => { if (c.mesh) { group.remove(c.mesh); c.mesh.geometry.dispose(); c.mesh = null; } c.state = 0; };
  let summer = !['winter'].includes(env.season); const have = (x, z) => { const tx = Math.floor(x / TILE), tz = Math.floor(z / TILE); return !inRange(tx, tz) || (layer.tiles.get(tx + '_' + tz)?.lod ?? -1) >= 0; }; ctx.collision.gates.set('storefronts', (x, z) => have(x - 20, z - 20) && have(x + 20, z - 20) && have(x - 20, z + 20) && have(x + 20, z + 20));
  const buildChunk = (c) => { c.state = 1; geoJobs++; const o = [Math.floor(c.cx), c.shops[0]?.y || 0, Math.floor(c.cz)]; c.o = o; W2.postMessage({ t: 'geo', key: c.k, summer, slots: c.shops.map(({ x, y, z, nx, nz, w, h, type, flags, walk, name, lang, seed, shop, sign }) => ({ x: x - o[0], y: y - o[1], z: z - o[2], nx, nz, w, h, type, flags, walk, name, lang, seed, shop, sign })) }); };
  W2.onerror = (e) => { console.error('storefronts geo', e.message); geoJobs = 0; };
  W2.onmessage = ({ data: m }) => { geoJobs--; const c = chunks.get(m.key); if (!c || c.state !== 1) return; if (c.mesh) { group.remove(c.mesh); c.mesh.geometry.dispose(); } c.mesh = null; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(m.g.position, 3)); g.setAttribute('normal', new THREE.BufferAttribute(m.g.normal, 4, true)); g.setAttribute('aCol', new THREE.BufferAttribute(m.g.color, 4, true)); g.setAttribute('uv', new THREE.BufferAttribute(m.g.uv, 2)); g.setIndex(new THREE.BufferAttribute(m.g.index, 1)); c.state = 2; if (!m.g.index.length) return; const me = new THREE.Mesh(g, mats.trim); me.position.fromArray(c.o); me.castShadow = me.receiveShadow = true; group.add(me); c.mesh = me; };
  // ---- atlas cells
  let stamp = 0;
  const face = (tier, id, j) => { const t = TIER[tier]; let e = t.map.get(id); if (!e) { t.map.set(id, e = { id, tier, j, cell: null, ready: false, seen: 0 }); want.push(e); } e.seen = stamp; return e; };
  const best = (tiers, id) => { for (const k of tiers) { const e = TIER[k].map.get(id); if (e?.ready) return e; } return null; };
  function pump() {
    while (pend.size < 6 && want.length) { const e = want.shift(), t = TIER[e.tier]; if (t.map.get(e.id) !== e || e.seen < stamp - 1) { if (t.map.get(e.id) === e) t.map.delete(e.id); continue; } if (!t.free.length) { let o = null; for (const v of t.map.values()) if (v.ready && v.seen < stamp && (!o || v.seen < o.seen)) o = v; if (!o) { t.map.delete(e.id); continue; } t.map.delete(o.id); t.free.push(o.cell); } e.cell = t.free.pop(); const id = ++ids; pend.set(id, e); W1.postMessage({ t: 'sign', id, w: t.w, h: t.h, j: e.j }); }
    let done = false; for (let i = 0; i < 3 && ups.length; i++) { const m = ups.shift(); if (m.t === 'sheet') { upload(sheets, 0, 0, m.layer, S2, S2, m.px); sheetsLeft--; continue; } const e = pend.get(m.id), t = TIER[e.tier]; pend.delete(m.id); upload(atlas, e.cell[0], e.cell[1], e.cell[2], t.w, t.h, m.px); e.ready = true; done = true; } if (done && !pend.size && !ups.length) dirty = true; else if (done) late = true;
  }
  let late = false;
  // ---- instance lists around the camera
  const org = new THREE.Vector3(), last = new THREE.Vector3(1e9, 0, 0); let P = null, lit = [];
  const put = (o, ...v) => { if (o.n >= o.cap) return; for (let k = 0; k < o.a.length; k++) { const A = o.a[k].array, i = o.n * 4, s = v[k]; A[i] = s[0]; A[i + 1] = s[1]; A[i + 2] = s[2]; A[i + 3] = s[3]; } o.n++; };
  const uv = (e) => { const t = TIER[e.tier], h = .5 / S; return [e.cell[0] / S + h, e.cell[1] / S + h, (e.cell[0] + t.w) / S - h, (e.cell[1] + t.h) / S - h]; }, Z4 = [0, 0, 0, 0];
  const sign = (x, y, z, a, w, h, d, st, e, rgb, em, ro, close) => put(signs, [x - org.x, y - org.y, z - org.z, a], [w, h, d, st], e ? uv(e) : Z4, [e ? e.cell[2] : -1, ...rgb], [em, ro, 0, close]);
  const stat = (x, y, z, a, w, h, d, L, c, n, m, em = 0, st = 9, flip = false) => { const e = .003, u0 = (c % n) / n + e, u1 = (c % n + 1) / n - e, v = (c / n | 0) / m + e, v1 = ((c / n | 0) + 1) / m - e; put(signs, [x - org.x, y - org.y, z - org.z, a], [w, h, d, st], flip ? [u1, v, u0, v1] : [u0, v, u1, v1], [100 + L, .5, .5, .5], [em, .55, 0, 48]); };
  const bar = (x, y, z, a, w, h, d, c, ro = .45) => put(signs, [x - org.x, y - org.y, z - org.z, a], [w, h, d, 9], Z4, [-1, c, c, c * 1.02], [0, ro, 0, 0]);
  const AWAY = Math.PI / 2;
  function shop(s, d) {
    const { d: D, l: L } = s, near = d < R1, y = s.y, off = near ? .3 : .2;
    if (!OPEN.has(s.shop)) put(wins, [s.x - org.x, y - org.y, s.z - org.z, s.a], [L.W, L.top, L.fb, L.stall], [L.x0, L.x1, L.dx, L.dw], [L.rec, L.transom, L.panes, L.depth], [D.interior, Math.abs(s.seed % 997) + .5, D.open, D.close], [pk(D.paint), pk(D.base), (D.shutter ? 1 : 0) | (D.type === T.vacant ? 2 : 0) | D.front << 4, D.day]);
    const lift = s.flags & F.SIDE ? .8 : 1; if (D.name) {
      const w = Math.max(1.5, (L.W - .1) * (D.style === 2 ? .94 : 1)) * lift, h = L.fh * .94, a = w / h, id = `${D.name}|${s.seed}`, j = { kind: 'fascia', name: D.name, sub: D.sub, bg: D.bg, fg: D.fg, font: D.font, style: D.style, seed: s.seed, a }, dep = [.17, .05, .05, .03, .06, .05][D.style];
      const e = d < 30 ? (face('xl', id, j), face('m', id, j), best(['xl', 'm', 'f'], id)) : d < R1 ? (face('m', id, j), best(['m', 'xl', 'f'], id)) : (face('f', id, j), best(['f', 'm', 'xl'], id)); sign(s.x + s.nx * off, y + L.fb + L.fh * .03, s.z + s.nz * off, s.a, w, h, dep, D.style, e, D.bgc ||= col(D.bg), [1, 1.5, .4, .25, 1.6, 1.3][D.style], D.style === 0 ? .3 : .5, D.close + .8);
      if (D.blade && d < 240) { const vert = s.lang === 1 || s.lang === 2 ? s.h > 6.5 && hash(s.seed, 50) < .7 : hash(s.seed, 50) < .12 && s.h > 7, bw = vert ? .75 : .8 + hash(s.seed, 51) * .35, bh = vert ? Math.min(3.6, s.h - L.top - .9) : bw * (.6 + hash(s.seed, 52) * .5), t = .12, sd = hash(s.seed, 53) < .5 ? -1 : 1, px = sd * (L.W / 2 - .35), by = vert ? L.top + .5 : L.fb - bh - .06 > 2.35 && !D.awning ? L.fb - bh - .06 : L.top + .25, bid = 'b' + id, e2 = (d < R1 && face('b', bid, { ...j, kind: 'blade', a: bw / bh }), best(['b'], bid)), out = .42 + bw / 2;
        const X = s.x + s.nz * px + s.nx * out, Z = s.z - s.nx * px + s.nz * out, A = s.a + AWAY; sign(X - Math.cos(A) * t / 2, y + by, Z - Math.sin(A) * t / 2, A, bw, bh, t, D.style === 2 || D.style === 3 ? 6 : 0, e2, D.bgc, D.style === 2 || D.style === 3 ? .3 : 1, .4, D.close + .8); if (near) bar(s.x + s.nz * px, y + by + bh + .02, s.z - s.nx * px, s.a, .04, .04, .42 + bw, .04); }
    }
    if (near && !(s.flags & (F.SIDE | F.PLAZA)) && s.walk > 2.4 && [T.restaurant, T.cafe, T.bar, T.clothing, T.bakery, T.gift, T.flowers].includes(D.type) && hash(s.seed, 54) < .38 && uHour.value > D.open && uHour.value < D.close) { const o = 1.0 + hash(s.seed, 55) * .5, px = L.W * .32 * (hash(s.seed, 56) < .5 ? -1 : 1), A = s.a + AWAY, c = D.type === T.cafe || D.type === T.bakery ? 12 : D.type === T.bar ? 13 : D.type === T.restaurant ? (hash(s.seed, 57) < .5 ? 11 : 15) : 14; stat(s.x + s.nz * px + s.nx * o, y + .04, s.z - s.nx * px + s.nz * o, A, .62, .95, .07, 0, c, 4, 4); }
    if (env.night > .05 && d < 110 && D.type !== T.vacant && uHour.value < D.close + .5 && uHour.value > D.open) lit.push([d, s]);
  }
  const REGC = [[REG.stop, .75, 2.1], [REG.oneway, .95, 2.4], [REG.max40, .62, 2.1], [REG.nopark, .42, 2.0], [REG.nostop, .42, 2.0], null, [REG.bike, .5, 2.2], [REG.tram, .62, 2.35], [REG.bus, .62, 2.35]];
  function plain(o, d) {
    if (o.k === 'graf') { stat(o.x, o.y + .15, o.z, o.a, o.w, o.h, .012, 2 + (o.s % 3), o.s >> 3 & 7, 2, 4); return; }
    if (o.k === 'bill') { const n = [Math.cos(o.a), Math.sin(o.a)], roof = (o.t & 3) === 0, wall = (o.t & 3) === 2, em = o.t & 16 ? ((o.t >> 2 & 3) === 2 ? 2.2 : .8) : 0, y = o.y + o.up; stat(o.x, y, o.z, o.a, o.w, o.h, .3, 5 + (o.s >> 3), o.s & 7, 2, 4, em, 9); if (!wall && d < 260) { const legs = roof ? Math.max(2, Math.round(o.w / 2.2)) : (o.t & 3) === 1 ? 1 : 2, up = roof ? 1.8 : o.up; for (let i = 0; i < legs; i++) { const p = (i + .5 - legs / 2) * o.w / legs * .85, X = o.x + n[1] * p - n[0] * .25, Z = o.z - n[0] * p - n[1] * .25; bar(X, y - up, Z, o.a, legs === 1 ? .5 : .12, up + (roof ? o.h * .9 : .3), legs === 1 ? .5 : .12, .16); } bar(o.x - n[0] * .1, y - .25, o.z - n[1] * .1, o.a, o.w, .1, 1.0, .2); } return; }
    if (d > 260) return;
    if (o.k === 'reg') { const c = REGC[o.t]; if (!c || d > 170) return; let id = c[0]; if (o.t === 2) id = o.v <= 30 ? REG.max30 : o.v >= 60 ? REG.max60 : o.v >= 50 ? REG.max50 : REG.max40; const w = c[1], h = o.t === 1 ? w : o.t === 0 ? w : w * 1.2, y = c[2], nx = Math.cos(o.a), nz = Math.sin(o.a); bar(o.x, o.y - .1, o.z, o.a, .055, y + h + .1, .05, .33); if (d < 45 || o.t !== 3) stat(o.x + nx * .055, o.y + y, o.z + nz * .055, o.a, w, h, .006, 0, id, 4, 4); return; }
    // street-name post
    const wp = o.modern ? .95 : .82, hp = o.modern ? .27 : .24, top = o.modern ? 2.95 : 2.75; bar(o.x, o.y - .1, o.z, o.a, .06, top + (o.modern ? .62 : .64), .06, o.modern ? .4 : .28); if (!o.modern) { bar(o.x, o.y + top + .54, o.z, o.a, .1, .06, .1, .2); bar(o.x, o.y + top + .6, o.z, o.a, .06, .07, .06, .2); }
    [[o.na, o.a, 0], [o.nb, o.b, 1]].forEach(([name, a, i]) => { const w = wp + Math.max(0, name.length - 12) * .025, A = a + AWAY, j = { kind: 'street', name, modern: o.modern, tab: o.tab, lang: o.lang, seed: o.seed, a: w / hp }, id = `s${name}|${o.modern}|${o.tab}`; if (d < R1) face('m', id, j); if (d < 22) face('xl', id, j); const e = d < 22 ? best(['xl', 'm'], id) : best(['m', 'xl'], id), ux = Math.cos(a), uz = Math.sin(a), f = w / 2 + .05; sign(o.x + ux * f - Math.cos(A) * .01, o.y + top + (i ? 0 : hp + .03), o.z + uz * f - Math.sin(A) * .01, A, w, hp, .02, 9, e, o.modern ? [.01, .05, .24] : [.8, .78, .72], .06, .4, 48); });
  }
  function rebuild(cam) {
    stamp++; org.set(Math.round(cam.x), Math.round(cam.y), Math.round(cam.z)); signs.m.position.copy(org); wins.m.position.copy(org); signs.n = wins.n = 0; lit = []; const L = []; for (const c of chunks.values()) { if (Math.hypot(c.cx - cam.x, c.cz - cam.z) > R2 + 91) continue; for (const s of c.shops) { const d = Math.hypot(s.x - cam.x, s.z - cam.z, (s.y - cam.y) * .8); if (d < R2) L.push([d, s, 1]); } for (const s of c.signs) { const d = Math.hypot(s.x - cam.x, s.z - cam.z, (s.y - cam.y) * .8); if (d < (s.k === 'bill' ? R2 : 260)) L.push([d, s, 0]); } }
    L.sort((a, b) => a[0] - b[0]); for (const [d, s, k] of L) k ? shop(s, d) : plain(s, d);
    for (const o of [signs, wins]) { o.g.instanceCount = o.n; for (const a of o.a) { a.clearUpdateRanges(); a.addUpdateRange(0, o.n * 4); a.needsUpdate = true; } o.m.visible = o.n > 0; }
    const LI = ctx.services.get('lighting'); if (LI?.addLights) { const m = Math.min(lit.length, 46), f = new Float32Array(m * 8); for (let i = 0; i < m; i++) { const s = lit[i][1], c = s.d.cool, w = Math.min(1.5, s.w / 6) * (6 + 9 * s.d.day); f.set([s.x + s.nx * 1.1, s.y + 2.1, s.z + s.nz * 1.1, w * (1 - c * .12), w * (.74 + c * .2), w * (.46 + c * .46), 8, 0], i * 8); } LI.addLights('storefronts', f); }
  }
  let tick = 0, nightWas = -1, hourWas = -1;
  ctx.events.on('teleport', () => { last.x = 1e9; });
  ctx.services.provide('storefronts', { refresh() { dirty = true; }, near(x, z, r) { const out = []; for (const c of chunks.values()) if (Math.hypot(c.cx - x, c.cz - z) < r + 91) for (const s of c.shops) if (Math.hypot(s.x - x, s.z - z) < r) out.push({ x: s.x, y: s.y, z: s.z, nx: s.nx, nz: s.nz, w: s.w, type: s.d.key, name: s.d.name, open: s.d.open, close: s.d.close, patio: !!(s.flags & (F.PATIO | F.CURB)), walk: s.walk, dx: s.l.dx, dw: s.l.dw, rec: s.l.rec, shop: s.shop || null }); return out; } });
  const api = { busy: true, stats: () => ({ signs: signs.n, wins: wins.n, chunks: chunks.size, meshes: [...chunks.values()].filter(c => c.mesh).length, pend: pend.size, want: want.length }), update(dt) {
    const cam = ctx.camera.position, h = env.time; uHour.value = h; pump(); tick += dt; const su = !['winter'].includes(env.season); if (su !== summer) { summer = su; for (const h of alive) wall(h); for (const c of chunks.values()) if (c.state === 2) c.state = 3; }
    const m = Math.hypot(cam.x - last.x, cam.y - last.y, cam.z - last.z); if (dirty || m > 14 || Math.abs(h - hourWas) > .25 || Math.abs(env.night - nightWas) > .2 || late && tick > .5) { if (tick > .12 || m > 200) { tick = 0; dirty = late = false; last.copy(cam); hourWas = h; nightWas = env.night; rebuild(cam); } }
    let job = null, jd = 1e9; for (const c of chunks.values()) { const d = Math.hypot(Math.max(0, Math.abs(c.cx - cam.x) - CH / 2), Math.max(0, Math.abs(c.cz - cam.z) - CH / 2), cam.y * .6); if (c.shops.length && d < R1 && (c.state === 0 || c.state === 3)) { if (d < jd) { jd = d; job = c; } } else if (d > R1 * 1.35 && c.state === 2) drop(c); } if (job && geoJobs < 2) buildChunk(job);
    api.busy = sheetsLeft > 0 || !!job || geoJobs > 0 || pend.size > 0 || want.length > 0 || ups.length > 0 || dirty || late;
  } };
  return api;
}
