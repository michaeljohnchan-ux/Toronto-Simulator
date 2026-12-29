#!/usr/bin/env node
/* Furniture stands on the terrain by itself, except what has a height of its own in the pack: d (items on bridges, 10 cm above the terrain) and the ends of the wires (absolute, 1/16 m).
   After the terrain changed:   node pipeline/reseat_furniture.mjs <folder with the terrain tiles the furniture was made on> [--dry]      ONCE per change (wires move by the difference old -> new)
   Lamps on a bridge are set on the deck that is drawn. Then: node pipeline/clear_track_objects.mjs */
import fs from 'fs'; import path from 'path'; import zlib from 'zlib'; import * as T from '../tools/tracks-lib.mjs'; import { decks } from '../tools/rail-lib.mjs';
const [dir] = process.argv.slice(2).filter(a => !a.startsWith('-')), dry = process.argv.includes('--dry'); if (!dir) { console.log('which terrain was it made on?'); process.exit(2); }
const had = new Map(), old = (k) => { if (!had.has(k)) { const f = path.join(dir, k + '.bin'); let t = null; if (fs.existsSync(f)) { let b = fs.readFileSync(f); if (b[0] === 31) b = zlib.gunzipSync(b); const n = b.readUInt32LE(0), h = JSON.parse(b.subarray(4, 4 + n)), [, o, c] = h.arrays.d, d = new Int16Array(new Uint8Array(b.subarray(4 + n + o, 4 + n + o + c * 2)).buffer), N = h.meta.n; t = { n: N, step: T.TILE / (N - 1), h: new Float32Array(c) }; for (let j = 0, i = 0; j < N; j++) { let v = 0; for (let q = 0; q < N; q++, i++) { v += d[i]; t.h[i] = v * .02 + h.meta.base; } } } had.set(k, t); } return had.get(k); };
const before = (x, z) => { const tx = Math.floor(x / T.TILE), tz = Math.floor(z / T.TILE), t = old(tx + '_' + tz); if (!t) return NaN; const m = t.n - 1.0001, fx = Math.min(m, (x - tx * T.TILE) / t.step), fz = Math.min(m, (z - tz * T.TILE) / t.step), i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, k = j * t.n + i, h = t.h; return (h[k] * (1 - u) + h[k + 1] * u) * (1 - v) + (h[k + t.n] * (1 - u) + h[k + t.n + 1] * u) * v; };
const D = decks(T.TILES), N = { 'lamps set on their deck': 0, 'other raised items': 0, 'wire ends': 0 }; let far = 0;
for (const [tx, tz] of T.TILES) {
  const f = `data/furniture/${tx}_${tz}.bin`, p = T.pack(f); if (!p) continue; const X = tx * T.TILE, Z = tz * T.TILE, lift = []; let ch = 0;
  for (let i = 0; i < p.t.length; i++) { if (!p.d[i]) continue; const x = X + p.x[i] / 64, z = Z + p.z[i] / 64, h = T.heightAt(x, z), dh = h - (before(x, z) || h), was = h - dh + p.d[i] * .1; let y = was;
    if (/^lamp/.test(T.TYPES[p.t[i]])) { const c = [.5, 1.5, 2.6].map(q => D.deckAt(x, z, was + q)).filter(q => q != null && Math.abs(q - was) < 2.5).sort((a, b) => Math.abs(a - was) - Math.abs(b - was)); if (c.length) y = c[0]; if (p.d[i] >= 250 && p.d[i] <= 255) y = D.deckAt(x, z, was + 14) ?? y; /* cut off at a byte: the viaducts are higher */ }
    const v = Math.max(1, Math.round((y - h) * 10)); if (v > 255 && p.d instanceof Uint8Array) { p.d = Uint16Array.from(p.d); far++; } if (v !== p.d[i]) { N[y !== was ? 'lamps set on their deck' : 'other raised items']++; p.d[i] = v; ch++; } if (Math.abs(y - was) > .05) lift.push([p.x[i] / 64, p.z[i] / 64, y - was]); }
  for (let w = 0; w < (p.w?.length || 0); w += 3) { const x = p.w[w] / 16, z = p.w[w + 2] / 16, l = lift.find(q => Math.hypot(q[0] - x, q[1] - z) < .7), b = before(X + x, Z + z), e = l ? l[2] : Number.isFinite(b) ? T.heightAt(X + x, Z + z) - b : 0, q = Math.round(e * 16); if (q) { p.w[w + 1] += q; ch++; N['wire ends']++; } }
  if (ch && !dry) T.writePack(path.join(T.ROOT, 'public', f), p);
}
console.log(JSON.stringify(N), far ? far + ' tiles need heights over 25.5 m: d is u16 there' : '');
