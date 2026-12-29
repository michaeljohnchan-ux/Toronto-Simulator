// Where the trees of a tile stand: decodes public/data/vegetation/<tile>.bin. Shared by the module and by tools/tracks-lib.mjs (track clearance), so that both see the same trees.
import { hash2 } from '../../core/util.js';
import { TI, MIX, FOREST, pickMix } from './species.js';
// the city's famous cherry groves (x, z, radius): High Park's Hillside Gardens, Robarts Library, Trinity Bellwoods
const GROVES = [[-6315, -120, 170], [-993, -2373, 70], [-2136, -118, 60]], inGrove = (x, z) => GROVES.some(g => (x - g[0]) ** 2 + (z - g[1]) ** 2 < g[2] * g[2]);
/** put(x, z (in the tile), height, crown radius, taxon, seed, 32 m cell, index) for every tree; index i >= 0 = entry of x,z,h,r,sp; -1 - q = forest entry fp[q].
 *  An entry with h = 0 or fp = 255 was taken out by pipeline/clear_track_objects.mjs: it keeps its place, because the seeds of all others hang on the index. */
export function placeTrees(p, X, Z, put) {
  const s = p.meta.s, fh = p.fh, tot = p.mix.reduce((a, b) => a + b, 0), inv = []; let c = 0; if (tot) for (let i = 0; i < 32; i++) if (p.mix[i]) inv.push([i, c += p.mix[i] / tot]);
  for (let ce = 0, i = 0; ce < 1024; ce++) for (let k = 0; k < p.cnt[ce]; k++, i++) { if (!p.h[i]) continue; const u = hash2(X + i * 3, Z + ce, 5), v = hash2(Z + i, X + ce, 9), x = (ce % 32) * 32 + (p.x[i] + .5) / s + (s === 1 ? u - .5 : 0), z = (ce >> 5) * 32 + (p.z[i] + .5) / s + (s === 1 ? v - .5 : 0), hh = p.h[i] / 2, rr = p.r[i] / 2; let t = p.sp[i];
    if (t > 31) { const cx = p.cx[ce]; t = inv.length && cx < 3 && v < .45 ? pickMix(inv, u) : pickMix(MIX[cx] || MIX[0], u); if (hh > 15 && (t === TI.cedar || t === TI.shrub || t === TI.ornamental || t === TI.cherry || t === TI.crab)) t = TI.silver; if (hh > 9 && rr < .2 * hh) t = v < .5 ? TI.spruce : TI.columnar; if (hh < 4 && rr > .5 * hh) t = TI.shrub; }
    if (hh > 2 && hh < 15 && inGrove(X + x, Z + z)) t = TI.cherry;
    put(x, z, hh, rr, t, u * .97 + .01, ce, i); }
  if (fh.length) for (let j = 0, q = 0; j < 128; j++) { let a = 0; for (let i = 0; i < 128; i++) { a += fh[j * 128 + i]; if (!a) continue; const f = p.fp[q++]; if (f === 255) continue; const x = i * 8 + (f & 7) + .5, z = j * 8 + (f >> 3) + .5, ce = (j >> 2) * 32 + (i >> 2), u = hash2(X + i, Z + j, 3), v = hash2(X + i, Z + j, 7), cx = p.cx[ce]; put(x, z, a * (.93 + .14 * v), Math.min(7.5, Math.max(4.4, a * .30 + .8) * (.92 + .3 * v)), pickMix(cx === 3 ? FOREST[1] : cx === 4 ? FOREST[2] : FOREST[0], u), v * .97 + .01, ce, -q); } }
}
