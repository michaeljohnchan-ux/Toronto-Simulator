/* The precast curbs along cycle tracks are drawn as loose boxes, not as part of the ground partition. Wheels and feet still have to meet them: r.bars = [x, z, ux, uz, top]... in tile metres. */
const HL = .9, HW = .11, at = (v) => Math.min(127, Math.max(0, v) >> 3);
/** height at (a, b) in 8 m cell c of ground mesh r: y, or the top of the curb that lies there */
export function barTop(r, c, a, b, y) {
  const B = r.bars; if (!B || !B.length) return y; let m = r.barCells;
  if (!m) { m = r.barCells = new Map(); for (let i = 0; i < B.length; i += 5) for (const s of [-HL, 0, HL]) { const k = at(B[i] + B[i + 2] * s) + 128 * at(B[i + 1] + B[i + 3] * s), l = m.get(k); if (!l) m.set(k, [i]); else if (l[l.length - 1] !== i) l.push(i); } }
  const l = m.get(c); if (l) for (let j = 0; j < l.length; j++) { const i = l[j], dx = a - B[i], dz = b - B[i + 1], s = dx * B[i + 2] + dz * B[i + 3], t = dz * B[i + 2] - dx * B[i + 3]; if (s < HL && s > -HL && t < HW && t > -HW && B[i + 4] > y) y = B[i + 4]; }
  return y;
}
