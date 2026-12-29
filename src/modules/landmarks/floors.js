/* Paving, plaza slabs and low steps of a landmark are drawn a few centimetres to a step above the terrain. This reads them off the model itself, so that feet stand on what is drawn and not in it. */
const LOW = .04, HIGH = .7, AREA = 6, SIDE = 8;
/** o: the placed object (world matrices up to date) -> floors for ctx.collision.addFloors: 8 m squares whose yAt is the drawn height, NaN where there is no paving. Pieces under 6 m2 (benches, boxes, sills) are left out. Works in slices of 4 ms */
export async function paving(o, heightAt) {
  const T = [], up = new Map(), par = [], find = (i) => { while (par[i] !== i) i = par[i] = par[par[i]]; return i; };
  const list = []; o.traverse(m => { if (m.isMesh) list.push(m); }); let t0 = performance.now();
  for (const m of list) {
    const P = m.geometry?.attributes?.position, mt = Array.isArray(m.material) ? m.material[0] : m.material; if (!m.isMesh || m.isInstancedMesh || !P || !mt || mt.transparent || mt.depthWrite === false) continue; const e = m.matrixWorld.elements, I = m.geometry.index, n = I ? I.count : P.count, v = new Float64Array(9);
    for (let i = 0; i + 2 < n; i += 3) {
      if (i % 1536 === 0 && performance.now() - t0 > 4) { await new Promise(r => setTimeout(r)); t0 = performance.now(); }
      for (let k = 0; k < 3; k++) { const a = I ? I.getX(i + k) : i + k, x = P.getX(a), y = P.getY(a), z = P.getZ(a); v[k * 3] = e[0] * x + e[4] * y + e[8] * z + e[12]; v[k * 3 + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; v[k * 3 + 2] = e[2] * x + e[6] * y + e[10] * z + e[14]; if (!k && v[1] > 60) break; } if (v[1] > 60) continue;
      const ux = v[3] - v[0], uy = v[4] - v[1], uz = v[5] - v[2], wx = v[6] - v[0], wy = v[7] - v[1], wz = v[8] - v[2], ny = uz * wx - ux * wz; if (ny < .02 || ny < .85 * Math.hypot(uy * wz - uz * wy, ny, ux * wy - uy * wx)) continue;
      let near = false, lo = 1e9, hi = -1e9; const N = Math.min(24, Math.max(3, Math.ceil(Math.sqrt(ny) / 6))); for (let g = 0; g <= N && !near; g++) for (let f = 0; f <= N - g; f++) { const a = f / N, b = g / N, h = v[1] + uy * a + wy * b - heightAt(v[0] + ux * a + wx * b, v[2] + uz * a + wz * b); if (h > LOW && h < HIGH) { near = true; break; } if (h < lo) lo = h; if (h > hi) hi = h; } if (lo < HIGH && hi > LOW) near = true; if (!near) continue;
      const id = par.length; par.push(id); T.push({ v: v.slice(), a: ny / 2, id }); for (let k = 0; k < 3; k++) { const q = Math.round(v[k * 3] * 8) * 4194304 + Math.round(v[k * 3 + 2] * 8), l = up.get(q); if (!l) { up.set(q, [[v[k * 3 + 1], id]]); continue; } for (const [y, j] of l) if (Math.abs(y - v[k * 3 + 1]) < .36) { const a = find(j), b = find(id); if (a !== b) par[a] = b; } if (l.length < 12) l.push([v[k * 3 + 1], id]); }
    } }
  const area = new Map(), sq = new Map(); for (const t of T) { const r = find(t.id); area.set(r, (area.get(r) || 0) + t.a); }
  for (const { v, id } of T) if (area.get(find(id)) >= AREA) for (let i = Math.floor(Math.min(v[0], v[3], v[6]) / SIDE); i * SIDE < Math.max(v[0], v[3], v[6]); i++) for (let j = Math.floor(Math.min(v[2], v[5], v[8]) / SIDE); j * SIDE < Math.max(v[2], v[5], v[8]); j++) { const k = i * 65536 + j; let l = sq.get(k); if (!l) sq.set(k, l = { i, j, t: [] }); l.t.push(v); }
  return [...sq.values()].map(({ i, j, t }) => ({ poly: [[i * SIDE, j * SIDE], [(i + 1) * SIDE, j * SIDE], [(i + 1) * SIDE, (j + 1) * SIDE], [i * SIDE, (j + 1) * SIDE]], paving: true, yAt(x, z) {
    let y = NaN; for (const v of t) { const ux = v[3] - v[0], uz = v[5] - v[2], wx = v[6] - v[0], wz = v[8] - v[2], D = ux * wz - uz * wx, s = ((x - v[0]) * wz - (z - v[2]) * wx) / D, r = (ux * (z - v[2]) - uz * (x - v[0])) / D; if (s < -1e-3 || r < -1e-3 || s + r > 1.001) continue; const h = v[1] + s * (v[4] - v[1]) + r * (v[7] - v[1]); if (!(y > h)) y = h; } return y; } }));
}
