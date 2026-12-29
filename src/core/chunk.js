/** Sort the triangles of a tile by cell, so that every cell is one stretch of the index buffer (see core/ranges.js). Runs in workers.
 *  pos: xyz array, idx: triangle indices (left alone), size: cell edge in m, n: cells per side -> {idx, cells: Float64Array [start, count, x0, y0, z0, x1, y1, z1] * k} */
export function chunk(pos, idx, size, n, o = 0) {
  const nt = idx.length / 3, c = new Uint16Array(nt), S = new Uint32Array(n * n + 1), B = new Float64Array(n * n * 6); for (let k = 0; k < n * n; k++) B.set([1e9, 1e9, 1e9, -1e9, -1e9, -1e9], k * 6);
  for (let t = 0; t < nt; t++) { let x = 0, z = 0; for (let j = 0; j < 3; j++) { const v = idx[t * 3 + j] * 3; x += pos[v]; z += pos[v + 2]; } const a = Math.min(n - 1, Math.max(0, Math.floor((x / 3 - o) / size))), b = Math.min(n - 1, Math.max(0, Math.floor((z / 3 - o) / size))), k = c[t] = b * n + a, q = k * 6; S[k + 1]++; for (let j = 0; j < 3; j++) { const v = idx[t * 3 + j] * 3; for (let e = 0; e < 3; e++) { const p = pos[v + e]; if (p < B[q + e]) B[q + e] = p; if (p > B[q + e + 3]) B[q + e + 3] = p; } } }
  for (let k = 0; k < n * n; k++) S[k + 1] += S[k]; const w = S.slice(), out = new idx.constructor(idx.length); for (let t = 0; t < nt; t++) { const k = w[c[t]]++ * 3; out[k] = idx[t * 3]; out[k + 1] = idx[t * 3 + 1]; out[k + 2] = idx[t * 3 + 2]; }
  const cells = []; for (let k = 0; k < n * n; k++) if (S[k + 1] > S[k]) cells.push(S[k] * 3, (S[k + 1] - S[k]) * 3, ...B.subarray(k * 6, k * 6 + 6)); return { idx: out, cells: new Float64Array(cells) };
}
