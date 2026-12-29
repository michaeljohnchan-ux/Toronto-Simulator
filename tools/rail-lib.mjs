/* Offline (node, no browser) access to what the city draws around the railway: the ground mesh from the real ground worker, the track beds / decks / platforms from the
   structures packs and the transit timetable. Used by test-rail-heights.mjs and test-transit.mjs. */
import fs from 'fs'; import zlib from 'zlib'; import path from 'path';
export const ROOT = path.resolve(import.meta.dirname, '..'), TILE = 1024;
const TY = { u8: Uint8Array, i8: Int8Array, u16: Uint16Array, i16: Int16Array, u32: Uint32Array, i32: Int32Array, f32: Float32Array };
export const { TY: _t, pack } = { TY, pack(p) { const f = path.join(ROOT, 'public', p); if (!fs.existsSync(f)) return null; let b = fs.readFileSync(f); if (b[0] === 31 && b[1] === 139) b = zlib.gunzipSync(b); const ab = b.buffer.slice(b.byteOffset, b.byteOffset + b.length), n = new DataView(ab).getUint32(0, true), h = JSON.parse(new TextDecoder().decode(new Uint8Array(ab, 4, n))), o = { meta: h.meta }; for (const k in h.arrays) { const [t, a, c] = h.arrays[k]; if (!TY[t]) throw new Error('type ' + t); o[k] = new TY[t](ab, 4 + n + a, c); } return o; } };
globalThis.onmessage = null; let got = null; globalThis.postMessage = (m) => { got = m; };
await import('../src/modules/ground/mesh.worker.js'); const groundJob = globalThis.onmessage;
const { decode, between } = await import('../src/core/height.js');
export const { strips, K, XQ, YQ } = await import('../src/modules/structures/consts.js');
export const { Decks } = await import('../src/modules/structures/decks.js');
export const { loadNet } = await import('../src/modules/transit/net.js');
export const net = () => loadNet({ loadPack: async (p) => pack(p) });
const TT = new Map(); export function terrain(tx, tz) { const k = tx + '_' + tz; if (!TT.has(k)) { const p = pack(`data/terrain/${k}.bin`); let t = null; if (p) t = decode(p, TILE);  TT.set(k, t); } return TT.get(k); }
export function heightAt(x, z) { const tx = Math.floor(x / TILE), tz = Math.floor(z / TILE), T = terrain(tx, tz); if (!T) return NaN; return between(T.h, T.w, T.n, T.n, (x - tx * TILE) / T.step, (z - tz * TILE) / T.step); }
/** Drawn ground of a tile: {surf(x, z) -> y | NaN} in world metres; lod 0 = the curb-level mesh, 1 = the mesh from 520 m to 2.3 km */
let HOLES = null; const holes = (tx, tz) => { if (!HOLES) { const f = new URL('../public/data/structures/trenches.json', import.meta.url); HOLES = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : []; } const x = tx * TILE, z = tz * TILE; return HOLES.filter(p => p.some(q => q[0] > x - 60 && q[0] < x + TILE + 60 && q[1] > z - 60 && q[1] < z + TILE + 60)); };      // railway trenches: cut out of the ground mesh, as in the game
const GG = new Map(); export function ground(tx, tz, lod = 0, excl = holes(tx, tz)) {
  const k = tx + '_' + tz + ':' + lod; if (GG.has(k)) return GG.get(k); const p = pack(`data/ground/${lod ? 'l1/' : ''}${tx}_${tz}.bin`), T = terrain(tx, tz); if (!p || !T) { GG.set(k, null); return null; }
  got = null; groundJob({ data: { id: 1, pack: p, tx, tz, lod, terrain: T, refBase: 0, excl } }); if (got.error) throw new Error(got.error); const { pos, idx, nt } = got, n = 128, cell = new Map();
  for (let i = 0; i < idx.length; i += 3) { const a = idx[i] * 3, b = idx[i + 1] * 3, c = idx[i + 2] * 3; if (Math.abs((pos[b] - pos[a]) * (pos[c + 2] - pos[a + 2]) - (pos[b + 2] - pos[a + 2]) * (pos[c] - pos[a])) < 1e-6) continue; const x0 = Math.max(0, Math.floor(Math.min(pos[a], pos[b], pos[c]) / 8)), x1 = Math.min(n - 1, Math.floor(Math.max(pos[a], pos[b], pos[c]) / 8)), z0 = Math.max(0, Math.floor(Math.min(pos[a + 2], pos[b + 2], pos[c + 2]) / 8)), z1 = Math.min(n - 1, Math.floor(Math.max(pos[a + 2], pos[b + 2], pos[c + 2]) / 8)); for (let q = z0; q <= z1; q++) for (let r = x0; r <= x1; r++) { const k2 = q * n + r; let L = cell.get(k2); if (!L) cell.set(k2, L = []); L.push(i); } }
  const g = { surf(X, Z) { const x = X - tx * TILE, z = Z - tz * TILE, L = cell.get(Math.min(127, z >> 3) * n + Math.min(127, x >> 3)); if (!L) return NaN; let y = -1e9; for (const i of L) { const A = idx[i] * 3, B = idx[i + 1] * 3, C = idx[i + 2] * 3, ax = pos[A], az = pos[A + 2], px = pos[B] - ax, pz = pos[B + 2] - az, qx = pos[C] - ax, qz = pos[C + 2] - az, d = px * qz - qx * pz, rx = x - ax, rz = z - az, u = (rx * qz - qx * rz) / d, v = (px * rz - rx * pz) / d; if (u < -1e-3 || v < -1e-3 || u + v > 1.002) continue; const h = pos[A + 1] + u * (pos[B + 1] - pos[A + 1]) + v * (pos[C + 1] - pos[A + 1]); if (h > y) y = h; } return y > -1e8 ? y : NaN; } }; GG.set(k, g); return g;
}
export const surf = (x, z, lod = 0, excl) => ground(Math.floor(x / TILE), Math.floor(z / TILE), lod, excl)?.surf(x, z) ?? NaN;
const SS = new Map(); export function structure(tx, tz) { const k = tx + '_' + tz; if (!SS.has(k)) SS.set(k, pack(`data/structures/${k}.bin`)); return SS.get(k); }
export function decks(tiles) { const D = new Decks(); for (const [a, b] of tiles) { const p = structure(a, b); if (p) D.add(a, b, p); } return D; }
/** platform rings of a tile in world metres: {ring:[[x,y,z]...], kind, h} */
export function platforms(tx, tz) { const p = structure(tx, tz), out = []; if (!p?.pn) return out; let o = 0; for (let i = 0; i < p.pn.length; i++) { const n = p.pn[i], ring = []; for (let j = o; j < o + n; j++) ring.push([p.px[j] / XQ - 128 + tx * TILE, p.py[j] / YQ, p.pz[j] / XQ - 128 + tz * TILE]); o += n; out.push({ ring, kind: p.pk[i], h: p.ph[i] / 100 }); } return out; }
export const quant = (a, qs = [0, .01, .05, .25, .5, .75, .95, .99, 1]) => { const s = Float64Array.from(a).sort(); return qs.map(q => +s[Math.min(s.length - 1, Math.floor(q * s.length))]?.toFixed(2)); };
