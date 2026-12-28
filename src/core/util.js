import { AREA } from './area.js';
// Small shared helpers. Coordinates: metres, origin CN Tower, +x east, +z SOUTH, +y up, y=0 lake surface.
export const TILE = 1024;
/** the day shown for a month (0-11): the 21st, but early May for the cherry blossom */
export const midMonth = (m) => new Date(2026, m, m === 4 ? 6 : 21);
export const RANGE = AREA.tiles;       // the tiles of the area that is loaded (core/area.js; the data on disk covers TX0..TZ1 in pipeline/common.py); its real outline is in core/edge.js
/** corners of that block of tiles which lie wholly beyond the edge */
const GONE = new Set();
export const CORE = { tx0: -5, tx1: 5, tz0: -6, tz1: 3 };           // full-detail downtown core
export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const mod = (a, n) => ((a % n) + n) % n;
export const tileOf = (x, z) => [Math.floor(x / TILE), Math.floor(z / TILE)];
export const inRange = (tx, tz) => tx >= RANGE.tx0 && tx <= RANGE.tx1 && tz >= RANGE.tz0 && tz <= RANGE.tz1 && !GONE.has(tx + '_' + tz);
/** a data file for a tile that is not on the map: there is nothing to ask the server for */
export const offMap = (path) => { const m = /^data\/(?!ui\/)(.*\/)[a-z_]*?(-?\d+)_(-?\d+)\.\w+$/.exec(path); if (!m) return false; const k = m[1] === 'buildings/far/' ? 4 : 1, x = +m[2] * k, z = +m[3] * k; return x > RANGE.tx1 || x + k - 1 < RANGE.tx0 || z > RANGE.tz1 || z + k - 1 < RANGE.tz0 || (k === 1 && GONE.has(x + '_' + z)); };
export const isCore = (tx, tz) => tx >= CORE.tx0 && tx <= CORE.tx1 && tz >= CORE.tz0 && tz <= CORE.tz1;

/** Deterministic PRNG: const r = rng(seed); r() -> [0,1) */
export function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export const hash2 = (x, y, s = 0) => { let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(s | 0, 2147483647); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
export function fnv1a(str) { let h = 0x811C9DC5; for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 0x01000193) >>> 0; return h >>> 0; }

export function pointInPoly(x, z, poly) {      // poly: [[x,z],...]
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i], [xj, zj] = poly[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
  }
  return c;
}

// --- geographic <-> local. Series-free transverse Mercator (UTM 17N, GRS80), < 1 mm in the city.
const A = 6378137, F = 1 / 298.257222101, K0 = 0.9996, LON0 = -81 * Math.PI / 180;
const E0 = 630090.916738127, N0 = 4833438.603020562;
const n = F / (2 - F), A1 = A / (1 + n) * (1 + n * n / 4 + n ** 4 / 64), e = Math.sqrt(F * (2 - F));
const al = [n / 2 - 2 / 3 * n * n + 5 / 16 * n ** 3, 13 / 48 * n * n - 3 / 5 * n ** 3, 61 / 240 * n ** 3];
const be = [n / 2 - 2 / 3 * n * n + 37 / 96 * n ** 3, n * n / 48 + n ** 3 / 15, 17 / 480 * n ** 3];
const de = [2 * n - 2 / 3 * n * n - 2 * n ** 3, 7 / 3 * n * n - 8 / 5 * n ** 3, 56 / 15 * n ** 3];
export function llToLocal(lon, lat) {
  const p = lat * Math.PI / 180, l = lon * Math.PI / 180 - LON0;
  const t = Math.sinh(Math.atanh(Math.sin(p)) - e * Math.atanh(e * Math.sin(p)));
  const xi = Math.atan2(t, Math.cos(l)), et = Math.atanh(Math.sin(l) / Math.sqrt(1 + t * t));
  let E = et, N = xi;
  for (let j = 1; j <= 3; j++) { E += al[j - 1] * Math.cos(2 * j * xi) * Math.sinh(2 * j * et); N += al[j - 1] * Math.sin(2 * j * xi) * Math.cosh(2 * j * et); }
  return [500000 + K0 * A1 * E - E0, N0 - K0 * A1 * N];
}
export function localToLL(x, z) {
  const xi = (N0 - z) / (K0 * A1), et = (x + E0 - 500000) / (K0 * A1);
  let X = xi, Y = et;
  for (let j = 1; j <= 3; j++) { X -= be[j - 1] * Math.sin(2 * j * xi) * Math.cosh(2 * j * et); Y -= be[j - 1] * Math.cos(2 * j * xi) * Math.sinh(2 * j * et); }
  const c = Math.asin(Math.sin(X) / Math.cosh(Y));
  let lat = c; for (let j = 1; j <= 3; j++) lat += de[j - 1] * Math.sin(2 * j * c);
  return [(LON0 + Math.atan2(Math.sinh(Y), Math.cos(X))) * 180 / Math.PI, lat * 180 / Math.PI];
}
