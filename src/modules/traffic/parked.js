// Parked cars of a tile, and how they stand on the ground. x = z = 0: taken out by pipeline/clear_track_objects.mjs (it keeps its place, the colours of the others depend on it).
import { TILE, hash2, rng } from '../../core/util.js';
import { TYPES, pickParked, pickColor } from './types.js';
export function parkedCars(ctx, T) {
  const d = T.parked, n = d?.x.length || 0, out = [], r = rng(T.tx * 7919 + T.tz * 104729 + 5), x0 = T.tx * TILE, z0 = T.tz * TILE;
  for (let i = 0; i < n; i++) {
    const x = x0 + d.x[i] / 64, z = z0 + d.z[i] / 64, yaw = d.h[i] / 256 * Math.PI * 2, type = pickParked(r(), d.k[i] / 80), D = TYPES[type], color = pickColor(type, r), seed = r(); if (!(d.x[i] | d.z[i]) || T.gone?.has(i) || ctx.exclusions.has('furniture', x, z) || ctx.exclusions.has('building', x, z)) continue;
    const s = Math.sin(yaw), c = Math.cos(yaw), wb = D.wheelbase / 2, a = ctx.heightAt(x + s * wb, z - c * wb), b = ctx.heightAt(x - s * wb, z + c * wb), y = (a + b) / 2 + 0.08, hw = D.width / 2, hl = D.length / 2;
    out.push({ T, solid: { poly: [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([p, q]) => [x + c * hw * p + s * hl * q, z + s * hw * p - c * hl * q]), y0: y - 0.5, y1: y + D.height }, x, y, z, yaw, pitch: Math.atan2(a - b, D.wheelbase), roll: 0, fit: -1, type, color, D, code: seed * 0.999, steer: (hash2(i, T.tx) - 0.5) * 0.5 });
  } return out;
}
/** stand a parked car on the drawn surface; c.bad when nothing could stand there (across a wall or step, inside a ramp). false: only the coarse ground was there, ask again later */
export function fitParked(S, c) {
  const D = c.D, h = D.wheelbase / 2, t = D.track / 2, s = Math.sin(c.yaw), k = -Math.cos(c.yaw), ref = S.ctx.heightAt(c.x, c.z); let soft = false; const w = (a, b) => { const y = S.exact(c.x + s * h * a - k * t * b, c.z + k * h * a + s * t * b, ref, false); soft ||= S.soft; return y; };
  const a = w(1, 1), b = w(1, -1), d = w(-1, 1), e = w(-1, -1); c.y = (a + b + d + e) / 4; c.pitch = Math.max(-0.3, Math.min(0.3, Math.atan2(a + b - d - e, 4 * h))); c.roll = Math.max(-0.14, Math.min(0.14, Math.atan2(a + d - b - e, 4 * t))); { const p = Math.sin(c.pitch) * h, q = Math.sin(c.roll) * t; c.bad = !soft && Math.max(Math.abs(c.y + p + q - a), Math.abs(c.y + p - q - b), Math.abs(c.y - p + q - d), Math.abs(c.y - p - q - e)) > 0.03; const k = S.d ? S.d.deckAt(c.x, c.z, c.y + 0.5) : null; if (!soft && k !== null && k > c.y + 0.35) c.bad = true; } c.solid.y0 = c.y - 0.5; c.solid.y1 = c.y + D.height; if (!soft) c.fit = S.genOf(c.T.tx, c.T.tz); return !soft;
}
