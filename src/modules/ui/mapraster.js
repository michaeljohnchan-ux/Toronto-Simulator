// Vector map -> raster tiles. Pure functions shared by the worker and the main-thread fallback. No DOM, no three.js.
// Levels: px per metre = 2**lv, tiles are PX square, world aligned (x east, z south).
export const PX = 512, LMIN = -6, LMAX = 2;
export const K = { MOTORWAY: 0, RAMP: 1, PRIMARY: 2, SECONDARY: 3, TERTIARY: 4, LOCAL: 5, SERVICE: 6, PED: 7, PATH: 8, CYCLE: 9, STEPS: 10, RAIL: 11, TRAM: 12, L1: 13, L2: 14, L4: 15, L5: 16, L6: 17, STREAM: 18 };
export const LINE_COLOUR = { 1: '#f2b705', 2: '#1d9a4c', 4: '#a3246f', 5: '#e8792b', 6: '#7e8a8c' };
const SUB = { 13: 1, 14: 2, 15: 4, 16: 5, 17: 6 };
// area kinds: water, park, wood, cemetery, sand, campus, plaza, railyard, golf, airfield, pitch
export const THEMES = {
  day: { land: '#e3e7e6', area: ['#b4cdd6', '#cbdcc7', '#bfd3ba', '#cfdacb', '#ece4cd', '#dcdfe0', '#edefee', '#d5dada', '#c9dcc3', '#d6dbdc', '#bdd4b9'], bld: '#cfd5d5', bldEdge: '#b9c1c2', road: '#ffffff', major: '#ffffff', mway: '#f7f3e6', casing: '#bcc5c6', mcase: '#8d999b', path: '#a9b3a8', rail: '#93a0a2', tram: '#8a989b', stream: '#a5c3ce', sub: 0.95 },
  night: { land: '#171c1f', area: ['#0c2430', '#1a2a22', '#17261f', '#1c2823', '#2b2a22', '#1d2326', '#262d30', '#1b2022', '#1a2b21', '#20272a', '#20352a'], bld: '#262d31', bldEdge: '#333c41', road: '#3d474b', major: '#56636a', mway: '#7b8587', casing: '#12171a', mcase: '#12171a', path: '#39443f', rail: '#4d595d', tram: '#546166', stream: '#123140', sub: 0.9 },
};
// metres wide, minimum px by level index lv+6
const W = { 0: 24, 1: 9, 2: 17, 3: 14, 4: 11, 5: 8.5, 6: 4.5, 7: 8, 8: 1.4, 9: 1.8, 10: 2, 11: 1.6, 12: 1.4 };
const MIN = { 0: [1.6, 2, 2.4, 3, 3.6, 4.4, 5, 6, 7], 1: [0, .8, 1, 1.3, 1.7, 2.2, 3, 4, 5], 2: [.9, 1.2, 1.5, 2.2, 3, 4, 5.4, 6, 7], 3: [.6, .9, 1.2, 1.7, 2.4, 3.4, 4.8, 6, 7], 4: [0, .5, .7, 1, 1.6, 2.6, 4, 6, 7], 5: [0, 0, 0, .5, .9, 1.7, 3, 5, 6], 6: [0, 0, 0, 0, 0, .6, 1.2, 2, 3], 7: [0, 0, 0, 0, .5, 1.2, 2, 4, 5], 8: [0, 0, 0, 0, 0, 0, .8, 1.1, 1.5], 9: [0, 0, 0, 0, 0, .5, .9, 1.2, 1.6], 10: [0, 0, 0, 0, 0, 0, .9, 1.4, 2], 11: [.5, .6, .7, .8, .9, 1, 1.2, 1.5, 2], 12: [0, 0, 0, 0, .5, .7, 1, 1.3, 1.8] };
const SUBW = [1.6, 2, 2.4, 3, 3.6, 4, 4.5, 5, 6];

const dv = (buf) => new DataView(buf);
export function unpackMap(buf) {
  const n = dv(buf).getUint32(0, true), hd = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))), T = { u8: Uint8Array, i8: Int8Array, u16: Uint16Array, i16: Int16Array, u32: Uint32Array }, o = { meta: hd.meta };
  for (const k in hd.arrays) { const [t, a, c] = hd.arrays[k]; o[k] = new T[t](buf, 4 + n + a, c); } return o;
}
/** zigzag varint deltas -> Float32Array of world metres (x,z interleaved) */
function points(d, counts, unit, ox, oz) {
  let N = 0; for (let i = 0; i < counts.length; i++) N += counts[i]; const out = new Float32Array(N * 2); let p = 0, x = 0, z = 0;
  const rd = () => { let v = 0, s = 0, b; do { b = d[p++]; v += (b & 127) * 2 ** s; s += 7; } while (b & 128); return v % 2 ? -(v + 1) / 2 : v / 2; };
  for (let i = 0; i < N; i++) { x += rd(); z += rd(); out[i * 2] = x * unit + ox; out[i * 2 + 1] = z * unit + oz; } return out;
}
/** rectangular buildings: cx, cz, half extents along the angle -> 4 corners each */
function rects(p, m) {
  const n = p.rw.length, out = new Float32Array(n * 8), run = (d) => { let q = 0, v = 0; return () => { let a = 0, s = 0, b; do { b = d[q++]; a += (b & 127) * 2 ** s; s += 7; } while (b & 128); return v += a % 2 ? -(a + 1) / 2 : a / 2; }; }, X = run(p.rx), Z = run(p.rz);
  for (let i = 0; i < n; i++) { const x = X() * .5 + m.x, z = Z() * .5 + m.z, a = p.ra[i] / 90 * Math.PI / 2, c = Math.cos(a), s = Math.sin(a), w = p.rw[i] * .25, h = p.rh[i] * .25; out.set([x - c * w + s * h, z - s * w - c * h, x + c * w + s * h, z + s * w - c * h, x + c * w - s * h, z + s * w + c * h, x - c * w - s * h, z - s * w + c * h], i * 8); } return out;
}
export function decode(buf) {
  if (!buf) return null; const p = unpackMap(buf), m = p.meta, o = { x: m.x, z: m.z, size: m.size };
  if (p.ak?.length) o.a = { k: p.ak, n: p.an, p: points(p.ad, p.an, m.unit, m.x, m.z) };
  if (p.lk?.length) o.l = { k: p.lk, n: p.ln, m: p.lm, p: points(p.ld, p.ln, m.unit, m.x, m.z) };
  if (p.rw?.length) o.r = rects(p, m);
  if (p.bn?.length) o.b = { k: p.bk, n: p.bn, p: points(p.bd, p.bn, 0.5, m.x, m.z) };
  return o;
}
/** which source files a raster tile needs: [path...] */
export function sources(lv, X, Y) {
  const S = PX / 2 ** lv, x0 = X * S, z0 = Y * S, out = [];
  if (lv <= -5) return ['map/0.bin'];
  const step = lv <= -2 ? 4096 : 2048, dir = lv <= -2 ? 1 : 2, lim = dir === 1 ? [-6, 5, -6, 1] : [-11, 10, -12, 3];
  for (let j = Math.floor(z0 / step); j * step < z0 + S; j++) for (let i = Math.floor(x0 / step); i * step < x0 + S; i++) if (i >= lim[0] && i <= lim[1] && j >= lim[2] && j <= lim[3]) out.push(`map/${dir}/${i}_${j}.bin`);
  return out;
}
export function draw(g, lv, X, Y, theme, tiles) {
  const T = THEMES[theme], s = 2 ** lv, S = PX / s, ox = X * S, oz = Y * S, li = lv + 6;
  g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.fillStyle = T.land; g.fillRect(0, 0, PX, PX);
  const box = [ox - 40 / s, oz - 40 / s, ox + S + 40 / s, oz + S + 40 / s];
  const path = (L, i0, n, close) => { const p = L.p; let k = i0 * 2; g.moveTo((p[k] - ox) * s, (p[k + 1] - oz) * s); for (let i = 1; i < n; i++) { k += 2; g.lineTo((p[k] - ox) * s, (p[k + 1] - oz) * s); } if (close) g.closePath(); };
  const hit = (L, i0, n) => { let a = 1e9, b = -1e9, c = 1e9, d = -1e9; const p = L.p; for (let i = i0; i < i0 + n; i++) { const x = p[i * 2], z = p[i * 2 + 1]; if (x < a) a = x; if (x > b) b = x; if (z < c) c = z; if (z > d) d = z; } return b >= box[0] && a <= box[2] && d >= box[1] && c <= box[3]; };
  // outside the mapped city: open lake to the south reads as water
  for (const t of tiles) { const A = t?.a; if (!A) continue; let at = 0, open = -1;
    for (let i = 0; i < A.k.length; i++) { const k = A.k[i] & 127, hole = A.k[i] & 128; if (!hole) { if (open >= 0) g.fill('evenodd'); g.beginPath(); g.fillStyle = T.area[k]; open = k; } path(A, at, A.n[i], true); at += A.n[i]; } if (open >= 0) g.fill('evenodd'); }
  if (lv >= -1) { g.fillStyle = T.bld; g.strokeStyle = T.bldEdge; g.lineWidth = lv >= 1 ? 1 : 0.6; for (const t of tiles) { const R = t?.r; if (R) { g.beginPath(); for (let i = 0; i < R.length; i += 8) { if (R[i] < box[0] || R[i] > box[2] || R[i + 1] < box[1] || R[i + 1] > box[3]) continue; g.moveTo((R[i] - ox) * s, (R[i + 1] - oz) * s); for (let j = 2; j < 8; j += 2) g.lineTo((R[i + j] - ox) * s, (R[i + j + 1] - oz) * s); g.closePath(); } g.fill(); if (lv >= 0) g.stroke(); }
    const B = t?.b; if (!B) continue; let at = 0; g.beginPath(); for (let i = 0; i < B.n.length; i++) { if (hit(B, at, B.n[i])) path(B, at, B.n[i], true); at += B.n[i]; } g.fill('evenodd'); if (lv >= 0) g.stroke(); } }
  // lines grouped by kind: casings first, then fills from minor to major
  const groups = new Map(); for (const t of tiles) { const L = t?.l; if (!L) continue; let at = 0; for (let i = 0; i < L.k.length; i++) { const k = L.k[i]; if (hit(L, at, L.n[i])) { if (!groups.has(k)) groups.set(k, []); groups.get(k).push(L, at, L.n[i]); } at += L.n[i]; } }
  const stroke = (k, col, w, dash) => { const G = groups.get(k); if (!G || w <= 0) return; g.beginPath(); for (let i = 0; i < G.length; i += 3) path(G[i], G[i + 1], G[i + 2]); g.strokeStyle = col; g.lineWidth = w; g.setLineDash(dash || []); g.stroke(); };
  const wd = (k) => { const m = MIN[k][li]; return m ? Math.max(m, W[k] * s * 0.92) : 0; };
  g.lineJoin = 'round'; g.lineCap = 'butt';
  stroke(K.STREAM, T.stream, Math.max(.7, 2.4 * s)); stroke(K.PATH, T.path, wd(8), lv >= 0 ? [4, 2.5] : [3, 2]); stroke(K.CYCLE, T.path, wd(9)); stroke(K.STEPS, T.path, wd(10), [1.5, 1.5]);
  g.lineCap = 'round'; const casing = lv >= -2, order = [6, 7, 5, 4, 3, 2, 1, 0];
  if (casing) for (const k of order) { const w = wd(k); if (w > 1.5) stroke(k, k < 2 ? T.mcase : T.casing, w + (lv >= 0 ? 2 : 1.4)); }
  else if (theme === 'day') for (const k of [3, 2, 0]) { const w = wd(k); if (w) stroke(k, k === 0 ? T.mcase : T.casing, w + 1); }
  for (const k of order) stroke(k, k < 2 ? T.mway : k < 4 ? T.major : T.road, wd(k));
  g.lineCap = 'butt'; stroke(K.TRAM, T.tram, wd(12)); const rw = wd(11); stroke(K.RAIL, T.rail, rw); if (lv >= -1) stroke(K.RAIL, T.rail, rw + 3.5, [1.2, 6]);
  g.lineCap = 'round'; for (const k in SUB) stroke(+k, LINE_COLOUR[SUB[k]], SUBW[li]); g.setLineDash([]);
}
/** fetch + decode with an LRU of source tiles, then paint. makeCanvas(w,h) -> canvas */
export function createRaster(base, makeCanvas) {
  const src = new Map(), MAX = 90;
  const get = (p) => { let e = src.get(p); if (e) { src.delete(p); src.set(p, e); return e; }
    e = fetch(base + p).then(async r => { if (!r.ok || (r.headers.get('content-type') || '').includes('text/html')) return null; const b = await r.arrayBuffer(), u = new Uint8Array(b, 0, Math.min(2, b.byteLength)); return decode(u[0] === 0x1f && u[1] === 0x8b ? await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() : b); }).catch(() => { src.delete(p); return null; });
    src.set(p, e); if (src.size > MAX) src.delete(src.keys().next().value); return e; };
  return async (lv, X, Y, theme) => { const tiles = await Promise.all(sources(lv, X, Y).map(get)), c = makeCanvas(PX, PX); draw(c.getContext('2d', { alpha: false }), lv, X, Y, theme, tiles); return c; };
}
