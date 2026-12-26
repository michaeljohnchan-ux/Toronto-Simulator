/** Small masonry vocabulary for the older Yonge Street buildings (grid frame, see _yonge_lib.js). Ignored by the loader. */
import { shopfront, glow } from './_yonge_lib.js';
/** point s metres along a wall facing dir (S,N: s = a; E,W: s = b), pushed out by off */
export const pt = (dir, pos, s, y, off = 0) => dir === 'S' ? [s, y, pos + off] : dir === 'N' ? [s, y, pos - off] : dir === 'E' ? [pos + off, y, s] : [pos - off, y, s];
const flip = { S: 1, N: -1, E: -1, W: 1 };                                    // +1: s grows to the right seen from the front
export const slab = (K, k, dir, pos, s0, s1, y0, y1, o0, o1) => { const p = pt(dir, pos, s0, y0, o0), q = pt(dir, pos, s1, y1, o1); return K.box(k, p[0], q[0], y0, y1, p[2], q[2]); };
export const out = (dir, pos, off) => pos + (dir === 'S' || dir === 'E' ? off : -off);
/** window with sill and lintel */
export function win(K, dir, pos, c, w, y0, y1, k = 'win', trim = 'trim') { K.face(k, dir, out(dir, pos, 0.04), c - w / 2, c + w / 2, y0, y1); if (trim) { slab(K, trim, dir, pos, c - w / 2 - 0.15, c + w / 2 + 0.15, y0 - 0.25, y0, 0, 0.22); slab(K, trim, dir, pos, c - w / 2 - 0.15, c + w / 2 + 0.15, y1, y1 + 0.35, 0, 0.16); } }
/** arched window; pointed: gothic. y1 = crown */
export function arch(K, dir, pos, c, w, y0, y1, { k = 'win', trim = 'trim', pointed = false, bars = 1, t = 0.28 } = {}) {
  const r = w / 2, rise = pointed ? r * 1.5 : r, ys = y1 - rise, n = 8, f = flip[dir], P = i => { const u = -1 + 2 * i / n, h = pointed ? Math.pow(1 - Math.abs(u) ** 1.7, 0.75) : Math.sqrt(Math.max(0, 1 - u * u)); return [c + u * r * f, ys + h * rise]; };
  K.face(k, dir, out(dir, pos, 0.05), c - r, c + r, y0, ys); for (let i = 0; i < n; i++) { const p = P(i), q = P(i + 1); K.b.quad(k, pt(dir, pos, p[0], ys, 0.05), pt(dir, pos, q[0], ys, 0.05), pt(dir, pos, q[0], q[1], 0.05), pt(dir, pos, p[0], p[1], 0.05), [[0, 0], [w / n, 0], [w / n, q[1] - ys], [0, p[1] - ys]]); if (trim) K.b.beam(trim, pt(dir, pos, p[0], p[1], 0.08), pt(dir, pos, q[0], q[1], 0.08), t, t); }
  if (trim) { for (const s of [-r, r]) slab(K, trim, dir, pos, c + s - t / 2, c + s + t / 2, y0, ys, 0, 0.2); slab(K, trim, dir, pos, c - r - t, c + r + t, y0 - 0.3, y0, 0, 0.3); for (let i = 1; i <= bars; i++) { const s = c - r + w * i / (bars + 1); slab(K, trim, dir, pos, s - 0.06, s + 0.06, y0, ys + rise * 0.7, 0.03, 0.12); } }
}
/** gabled roof with end walls; ridge along 'a' or 'b' */
export function gable(K, roof, wall, a0, a1, b0, b1, y, rise, axis) { const b = K.b, m = axis === 'b' ? (a0 + a1) / 2 : (b0 + b1) / 2, t = y + rise;
  if (axis === 'b') { b.quad(roof, [a0, y, b0], [a0, y, b1], [m, t, b1], [m, t, b0]).quad(roof, [a1, y, b1], [a1, y, b0], [m, t, b0], [m, t, b1]); if (wall) b.tri(wall, [a0, y, b1], [a1, y, b1], [m, t, b1]).tri(wall, [a1, y, b0], [a0, y, b0], [m, t, b0]); }
  else { b.quad(roof, [a1, y, b0], [a0, y, b0], [a0, t, m], [a1, t, m]).quad(roof, [a0, y, b1], [a1, y, b1], [a1, t, m], [a0, t, m]); if (wall) b.tri(wall, [a0, y, b0], [a0, y, b1], [a0, t, m]).tri(wall, [a1, y, b1], [a1, y, b0], [a1, t, m]); } }
/** theatre marquee projecting d metres from a wall: lit soffit, letterboards on three sides, chaser bulbs */
export function marquee(K, S, dir, pos, s0, s1, y, h, d, text, { bulbs = true } = {}) {
  slab(K, 'black', dir, pos, s0, s1, y, y + h, 0, d); slab(K, 'tube', dir, pos, s0 + 0.4, s1 - 0.4, y - 0.05, y, 0.4, d - 0.4); slab(K, 'gold', dir, pos, s0 - 0.1, s1 + 0.1, y + h, y + h + 0.18, 0, d + 0.1); slab(K, 'gold', dir, pos, s0 - 0.1, s1 + 0.1, y - 0.12, y - 0.05, 0, d + 0.1);
  const f = out(dir, pos, d + 0.03); K.face('board', dir, f, s0 + 0.3, s1 - 0.3, y + 0.25, y + h - 0.25); const e = S.uv[text], th = Math.min(h - 0.7, (s1 - s0 - 1) / e.asp); K.text(S, text, dir, out(dir, pos, d + 0.06), (s0 + s1) / 2, y + (h - th) / 2, th);
  if (bulbs) for (let s = s0 + 0.2; s < s1; s += 0.6) for (const v of [y + 0.1, y + h - 0.12]) slab(K, 'tube', dir, pos, s - 0.06, s + 0.06, v - 0.06, v + 0.06, d, d + 0.08);
}
export const mats = (lib, ctx, extra = {}) => { const { mat, facade } = lib; return {
  brick: mat({ pbr: 'brick_red', scale: 2 }), yellow: mat({ pbr: 'brick_buff', scale: 2, color: 0xd8c79c }), stone: mat({ pbr: 'limestone', scale: 3, color: 0xe0d8c8 }), trim: mat({ color: 0xd6cdbb, roughness: 0.75 }), granite: mat({ pbr: 'granite_dark', scale: 3 }), black: mat({ color: 0x15171a, roughness: 0.5, metalness: 0.4 }), red: mat({ color: 0xa3121a, roughness: 0.45 }), gold: mat({ color: 0xb58a3c, roughness: 0.35, metalness: 0.8 }), bronze: mat({ color: 0x6d5236, roughness: 0.4, metalness: 0.7 }),
  slate: mat({ pbr: 'roof_shingles', scale: 2, color: 0x6b6f75 }), roof: mat({ pbr: 'roof_gravel', scale: 3 }), panel: mat({ pbr: 'metal_panel', scale: 3, color: 0xc4c9cd, metalness: 0.35 }), win: facade({ floor: 2.2, bay: 0.75, glass: 0x2c3a40, wall: 0x3a3631, spandrel: 0.04, frame: [0.07, 0.07], litRatio: 0.55, litColor: 0xffcf8a, seed: 17 }), shop: shopfront(ctx, { bay: 5, height: 4.4, transom: 3.3, seed: 51 }), tube: glow(ctx, 0xfff0d2, 3, 0.8), ...extra }; };
