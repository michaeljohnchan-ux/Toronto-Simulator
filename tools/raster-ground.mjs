/* What is drawn on the ground, as a picture: one byte (class code, pipeline/build_ground.py C; 255 nothing) per half metre and tile, for pipeline/smooth_roads.py, which puts the walls beside the pavements exactly on their edges.
     node tools/raster-ground.mjs <folder> [tx,tz ...]   writes <folder>/d<tx>_<tz>.bin (2048 x 2048), only where the ground tile is newer */
import fs from 'fs'; const [dir, ...T] = process.argv.slice(2), ROOT = new URL('../', import.meta.url).pathname, { pack } = await import(ROOT + 'tools/rail-lib.mjs'); await import(ROOT + 'src/modules/ground/mesh.worker.js'); const job = globalThis.onmessage; let got; globalThis.postMessage = m => { got = m; };
const N = 2048, all = T.length ? T.map(v => v.split(',').map(Number)) : fs.readdirSync(ROOT + 'public/data/ground').filter(f => /^-?\d+_-?\d+\.bin$/.test(f)).map(f => f.slice(0, -4).split('_').map(Number));
for (const [x, z] of all) {
  const src = ROOT + `public/data/ground/${x}_${z}.bin`, dst = `${dir}/d${x}_${z}.bin`; if (!T.length && fs.existsSync(dst) && fs.statSync(dst).mtimeMs > fs.statSync(src).mtimeMs) continue;
  job({ data: { id: 1, pack: pack(`data/ground/${x}_${z}.bin`), tx: x, tz: z, lod: 0, terrain: { n: 257, step: 4, h: new Float32Array(257 * 257), w: null }, refBase: 0, excl: [] } }); if (got.error) throw Error(got.error);
  const { pos, idx, mat, cs } = got, o = new Uint8Array(N * N).fill(255), nt = cs[16384];
  for (let t = 0; t < nt; t++) { const A = idx[t * 3] * 3, B = idx[t * 3 + 1] * 3, C = idx[t * 3 + 2] * 3, m = mat[idx[t * 3]], c = m & 255; if (c === 39 || c === 31 || c === 32) continue;
    const ax = pos[A] * 2, az = pos[A + 2] * 2, bx = pos[B] * 2, bz = pos[B + 2] * 2, cx = pos[C] * 2, cz = pos[C + 2] * 2, d = (bx - ax) * (cz - az) - (cx - ax) * (bz - az); if (Math.abs(d) < 1e-6) continue; const cast = c === 10;
    for (let j = Math.max(0, Math.ceil(Math.min(az, bz, cz) - .5)); j < N && j + .5 <= Math.max(az, bz, cz); j++) for (let i = Math.max(0, Math.ceil(Math.min(ax, bx, cx) - .5)); i < N && i + .5 <= Math.max(ax, bx, cx); i++) { const px = i + .5 - ax, pz = j + .5 - az, u = (px * (cz - az) - (cx - ax) * pz) / d, v = ((bx - ax) * pz - px * (bz - az)) / d; if (u < -1e-6 || v < -1e-6 || u + v > 1 + 1e-6) continue; const k = j * N + i; if (cast && o[k] !== 255) continue; o[k] = c; } }
  fs.writeFileSync(dst, o); console.log('drawn classes of', x, z);
}
