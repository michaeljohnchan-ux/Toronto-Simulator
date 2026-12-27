// Buildings worker: fetches tiles, builds merged geometry per tile (mid / reduced) and per 128 m cell (relief), and rasterises the city height map for reflections.
import { Tile } from './prep.js';
import { buildTile, buildCell, undersides, Builder } from './build.js';
import { buffers } from './geo.js';
import { TILE, GRID } from './consts.js';
import * as P from './poly.js';
import { under, lift } from './under.js';
import { offMap } from '../../core/util.js';
import { tileSolids, reliefSolids } from './solids.js';
let base = '', excl = []; const tiles = new Map(), terr = new Map();
const T = { u8: Uint8Array, i8: Int8Array, u16: Uint16Array, i16: Int16Array, u32: Uint32Array, i32: Int32Array, f32: Float32Array };
async function pack(path) {
  if (offMap(path)) return null;
  const r = await fetch(base + path); if (!r.ok || (r.headers.get('content-type') || '').includes('text/html')) return null; let buf = await r.arrayBuffer(); const u = new Uint8Array(buf, 0, Math.min(2, buf.byteLength)); if (u[0] === 0x1f && u[1] === 0x8b) buf = await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const n = new DataView(buf).getUint32(0, true), h = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))), o = { meta: h.meta }; for (const k in h.arrays) { const [t, f, c] = h.arrays[k]; o[k] = new T[t](buf, 4 + n + f, c); } return o;
}
function terrain(tx, tz) { const k = tx + '_' + tz; if (!terr.has(k)) terr.set(k, pack(`data/terrain/${k}.bin`).then(p => { if (!p) return null; const n = p.meta.n, h = new Float32Array(n * n), d = p.d; for (let j = 0, i = 0; j < n; j++) { let v = 0; for (let c = 0; c < n; c++, i++) { v += d[i]; h[i] = v * 0.02 + p.meta.base; } } return { n, h, step: TILE / (n - 1) }; }).catch(() => null)); return terr.get(k); }
const sampler = (t, tx, tz) => t ? (x, z) => { const fx = Math.max(0, Math.min(t.n - 1.001, (x - tx * TILE) / t.step)), fz = Math.max(0, Math.min(t.n - 1.001, (z - tz * TILE) / t.step)), i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, k = j * t.n + i, h = t.h; return (h[k] * (1 - u) + h[k + 1] * u) * (1 - v) + (h[k + t.n] * (1 - u) + h[k + t.n + 1] * u) * v; } : null;
const roads = new Map(), street = (tx, tz) => { const k = tx + '_' + tz; if (!roads.has(k)) roads.set(k, pack(`data/traffic/${k}.bin`).catch(() => null)); return roads.get(k); };
/** buildings that reach over the tile border stand on the neighbour's ground there */
async function across(o, tx, tz, own) {
  const N = new Map(); for (let i = 0; i < o.n; i++) { const b = o.bb; for (const X of [b[i * 4], b[i * 4 + 2]]) for (const Z of [b[i * 4 + 1], b[i * 4 + 3]]) { const a = tx + Math.floor(X / TILE), c = tz + Math.floor(Z / TILE); if (a !== tx || c !== tz) N.set(a + '_' + c, [a, c]); } }
  if (!N.size) return; for (const [k, [a, c]] of N) N.set(k, sampler(await terrain(a, c), a, c)); o.terrain = (x, z) => { const a = Math.floor(x / TILE), c = Math.floor(z / TILE); return ((a !== tx || c !== tz) && N.get(a + '_' + c) || own)(x, z); };
}
function tile(tx, tz) { const k = tx + '_' + tz; if (!tiles.has(k)) { tiles.set(k, Promise.all([pack(`data/buildings/${k}.bin`), terrain(tx, tz), pack(`data/storefronts/${k}.bin`).catch(() => null)]).then(async ([d, t, s]) => { if (!d || !d.id?.length) return null; const o = new Tile(d, tx, tz, excl, sampler(t, tx, tz)); if (t) { await across(o, tx, tz, o.terrain); lift(o); await under(o, street); } if (s?.x) o.shops = Array.from(s.x, (x, i) => [x / 60, s.z[i] / 60, s.w[i] / 100]); return o; })); } return tiles.get(k); }
const strip = (b) => ({ g: b.G.ni ? b.G.finish() : null, t: b.T && b.T.ni ? b.T.finish() : null, minY: b.minY, maxY: b.maxY, lamps: new Float32Array(b.lamps), reds: new Float32Array(b.reds || []), err: b.err });
/** arrays the main thread keeps for picking / collision */
const query = (t) => { const d = t.d; const open = new Uint8Array(t.n); for (const i of t.under?.keys() || []) open[i] = 1; return { n: t.n, open, skip: t.skip.slice(), ring0: d.ring0.slice(), vert0: d.vert0.slice(), xz: d.xz.slice(), base: d.base.slice(), min: d.min.slice(), h: d.h.slice(), rh: d.rh.slice(), id: d.id.slice(), style: d.style.slice(), fl: d.fl.slice(), flags: d.flags.slice(), names: d.meta.names || {} }; };
const qbufs = (q) => [q.open, q.skip, q.ring0, q.vert0, q.xz, q.base, q.min, q.h, q.rh, q.id, q.style, q.fl, q.flags].map(a => a.buffer);

const jobs = {
  /** the walls to bump into: wanted before anything is drawn, so geometry jobs let these pass */
  async solids({ tx, tz }) { const t = await tile(tx, tz); if (!t) return [null]; const o = tileSolids(t); return [o, Object.values(o).map(a => a.buffer)]; },
  async tile({ tx, tz, lod, q }) { const t = await tile(tx, tz); if (!t) return [null]; const b = buildTile(t, lod), o = strip(b); o.ranges = b.ranges; o.ys = b.ys; o.split = b.split; const X = b.X, tr = [...buffers(o.g), o.lamps.buffer, o.reds.buffer, b.ranges.buffer, b.ys.buffer]; if (X.ni) { o.x = { pos: X.pos.slice(0, X.nv * 3), idx: X.nv > 65535 ? X.idx.slice(0, X.ni) : Uint16Array.from(X.idx.subarray(0, X.ni)), r: b.xr, b: b.xb }; tr.push(o.x.pos.buffer, o.x.idx.buffer, b.xr.buffer, b.xb.buffer); } if (q) { o.q = query(t); tr.push(...qbufs(o.q)); } return [o, tr]; },
  async cell({ tx, tz, cell, lod }) { const t = await tile(tx, tz); if (!t || !t.cells[cell].length) return [null]; const b = buildCell(t, cell, lod), o = strip(b); o.x = b.G.ni ? undersides(b.G, lod ? 1.2 : 0.25) : null; if (b.G.rec) o.s = reliefSolids(t, b.G.rec); return [o, [...(o.s ? [o.s.buffer] : []), ...buffers(o.g), ...buffers(o.t), o.lamps.buffer, o.reds.buffer, ...(o.x ? [o.x.buffer] : [])]]; },
  async far({ bx, bz }) { const d = await pack(`data/buildings/far/${bx}_${bz}.bin`); if (!d || !d.id?.length) return [null]; const t = new Tile(d, bx * 4, bz * 4, excl, null, 4); const b = new Builder(t, 4), rg = new Uint32Array(64); /* tall buildings first, then the low ones that only show from above */ for (let c = 0; c < 32; c++) { rg[c * 2] = b.G.ni; for (const i of t.cells[c & 15]) { if (d.h[i] * 0.05 < 28 !== c > 15) continue; try { b.building(i); } catch (e) { b.err = String(e.stack).slice(0, 300); } } rg[c * 2 + 1] = b.G.ni - rg[c * 2]; } const o = strip(b); o.ranges = rg; return [o, [...buffers(o.g), o.lamps.buffer, o.reds.buffer, rg.buffer]]; },
  /** height map in the street-grid frame: size n texels of m metres centred on x,z */
  async city({ x, z, n, m }) {
    const out = new Uint8Array(n * n * 4), a0 = Math.round((x * GRID[0] + z * GRID[1]) / m) * m - n * m / 2, b0 = Math.round((-x * GRID[1] + z * GRID[0]) / m) * m - n * m / 2, R = n * m * 0.71, x0 = Math.floor((x - R) / TILE), x1 = Math.floor((x + R) / TILE), z0 = Math.floor((z - R) / TILE), z1 = Math.floor((z + R) / TILE);
    // terrain first (coarse 8x8 texel blocks)
    for (let tz = z0; tz <= z1; tz++) for (let tx = x0; tx <= x1; tx++) await terrain(tx, tz);
    const S = new Map(); const hAt = async (px, pz) => 0; const gs = {}; for (let tz = z0; tz <= z1; tz++) for (let tx = x0; tx <= x1; tx++) gs[tx + '_' + tz] = sampler(await terrain(tx, tz), tx, tz);
    for (let j = 0; j < n; j += 8) for (let i = 0; i < n; i += 8) { const a = a0 + (i + 4) * m, b = b0 + (j + 4) * m, px = a * GRID[0] - b * GRID[1], pz = a * GRID[1] + b * GRID[0], g = gs[Math.floor(px / TILE) + '_' + Math.floor(pz / TILE)], h = g ? g(px, pz) : 0, v = Math.max(0, Math.min(255, Math.sqrt(Math.max(0, h - 1) / 640) * 255)); for (let k = 0; k < 8; k++) { const r = ((j + k) * n + i) * 4; for (let q = 0; q < 8; q++) { out[r + q * 4] = 96; out[r + q * 4 + 1] = 98; out[r + q * 4 + 2] = 92; out[r + q * 4 + 3] = v; } } }
    for (let tz = z0; tz <= z1; tz++) for (let tx = x0; tx <= x1; tx++) { const t = await tile(tx, tz); if (!t) continue; const d = t.d; for (let i = 0; i < t.n; i++) { if (d.min[i] * 0.05 > 14) continue; raster(out, n, m, a0, b0, t, i); } }
    return [{ data: out, a0, b0, n, m }, [out.buffer]]; },
  async excl({ list }) { excl = list; return [null]; },
  async drop({ tx, tz }) { tiles.delete(tx + '_' + tz); return [null]; },
};
function raster(out, n, m, a0, b0, t, i) {
  const p = t.ring(i).map(([x, z]) => { const X = x + t.ox, Z = z + t.oz; return [(X * GRID[0] + Z * GRID[1] - a0) / m, (-X * GRID[1] + Z * GRID[0] - b0) / m]; }); let y0 = 1e9, y1 = -1e9, x0 = 1e9, x1 = -1e9; for (const q of p) { y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); } if (x1 < 0 || y1 < 0 || x0 > n || y0 > n) return;
  const d = t.d, h = (d.base[i] + d.h[i] + d.rh[i] * 0.5) * 0.05, v = Math.max(0, Math.min(255, Math.round(Math.sqrt(Math.max(0, h) / 640) * 255))), st = d.style[i], gl = st === 1 || st === 4 || st === 2, r = gl ? d.wall[i * 3] * 0.55 : d.wall[i * 3], g = gl ? d.wall[i * 3 + 1] * 0.6 : d.wall[i * 3 + 1], b = gl ? d.wall[i * 3 + 2] * 0.65 : d.wall[i * 3 + 2];
  for (let y = Math.max(0, Math.floor(y0)); y <= Math.min(n - 1, Math.floor(y1)); y++) { const c = y + 0.5, xs = []; for (let k = 0, j = p.length - 1; k < p.length; j = k++) { const A = p[k], B = p[j]; if ((A[1] > c) !== (B[1] > c)) xs.push(A[0] + (c - A[1]) / (B[1] - A[1]) * (B[0] - A[0])); } xs.sort((a, b) => a - b); for (let k = 0; k + 1 < xs.length; k += 2) for (let x = Math.max(0, Math.round(xs[k])); x < Math.min(n, Math.round(xs[k + 1])); x++) { const o = (y * n + x) * 4; if (out[o + 3] <= v) { out[o] = r; out[o + 1] = g; out[o + 2] = b; out[o + 3] = v; } } }
}
let urgent = 0; const waiting = [];
onmessage = async ({ data }) => { if (data.init) { base = data.init; excl = data.excl || []; return; } const first = data.job === 'solids'; try { if (first) urgent++; else { await new Promise(r => setTimeout(r)); while (urgent) await new Promise(r => waiting.push(r)); } const [r, tr] = await jobs[data.job](data); postMessage({ id: data.id, r }, tr || []); } catch (e) { postMessage({ id: data.id, r: null, error: String(e.stack || e) }); } if (first && !--urgent) for (const f of waiting.splice(0)) f(); };
