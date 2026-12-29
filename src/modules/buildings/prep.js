// Decodes a building tile (docs/buildings-format.md) into per-building records with classified edges.
import { edgeDist } from '../../core/edge.js';
import { K, F, L, FR, CELL, TILE, NC } from './consts.js';
import * as P from './poly.js';

export const hash = (a, b = 0) => { let h = Math.imul(a ^ 0x9E3779B9, 0x85EBCA6B) ^ Math.imul(b + 0x7F4A7C15 | 0, 0xC2B2AE35); h = Math.imul(h ^ (h >>> 15), 0x2C1B3C6D); h = Math.imul(h ^ (h >>> 12), 0x297A2D39); return ((h ^ (h >>> 15)) >>> 0) / 4294967296; };
export const mulc = (c, k) => [Math.min(255, c[0] * k), Math.min(255, c[1] * k), Math.min(255, c[2] * k)];
export const mixc = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const HOUSE = new Set([7, 8, 9, 10, 17, 19]);

export class Tile {
  /** d = unpacked arrays, tx,tz, excl = list of {bb, poly} in world metres, terrain(x,z) world or null */
  constructor(d, tx, tz, excl, terrain, far = 0) {
    this.d = d; this.tx = tx; this.tz = tz; this.ox = tx * TILE; this.oz = tz * TILE; this.terrain = terrain; const n = d.id.length; this.n = n; this.b = new Array(n); this.skip = new Uint8Array(n); this.cells = Array.from({ length: NC * NC }, () => []); const cs = far ? TILE : CELL, nc = far || NC, xs = d.meta.scale ? 1 / d.meta.scale : far ? (far * TILE + 512) / 65536 : 1 / 40; this.xs = xs;
    this.cx = new Float32Array(n); this.cz = new Float32Array(n); this.bb = new Float32Array(n * 4); this.bins = new Map();
    // a canopy is one thin roof: a stacked upper part with a body of its own is a storey or a tower, not another plate
    if (d.min) for (let i = 0; i < n; i++) if (d.style[i] === 22 && d.min[i] > 0) { const b = (d.h[i] - d.min[i]) * 0.05; if (b > 2.5) d.style[i] = b > 12 ? 3 : 14; }
    for (let i = 0; i < n; i++) {
      const r = d.ring0[i], v0 = d.vert0[r], v1 = d.vert0[r + 1]; let a = 1e9, b = -1e9, c = 1e9, e = -1e9, sx = 0, sz = 0; for (let k = v0; k < v1; k++) { const x = d.xz[k * 2] * xs - 256, z = d.xz[k * 2 + 1] * xs - 256; sx += x; sz += z; if (x < a) a = x; if (x > b) b = x; if (z < c) c = z; if (z > e) e = z; }
      const cx = sx / (v1 - v0), cz = sz / (v1 - v0); this.cx[i] = cx; this.cz[i] = cz; this.bb.set([a, c, b, e], i * 4);
      if (v1 - v0 < 3 || excluded(excl, cx + this.ox, cz + this.oz)) { this.skip[i] = 1; continue; }
      const gx = Math.max(0, Math.min(nc - 1, Math.floor(cx / cs))), gz = Math.max(0, Math.min(nc - 1, Math.floor(cz / cs))); this.cells[gz * nc + gx].push(i); if (far) continue;
      for (let gz = Math.floor((c - 3) / 24); gz <= Math.floor((e + 3) / 24); gz++) for (let gx = Math.floor((a - 3) / 24); gx <= Math.floor((b + 3) / 24); gx++) { const k = gx * 4096 + gz; let l = this.bins.get(k); if (!l) this.bins.set(k, l = []); l.push(i); }
    }
  }
  top(i) { return (this.d.base[i] + this.d.h[i]) * 0.05; }
  raw(i, r) { const d = this.d, v0 = d.vert0[r], v1 = d.vert0[r + 1], p = []; for (let k = v0; k < v1; k++) p.push([d.xz[k * 2] * this.xs - 256, d.xz[k * 2 + 1] * this.xs - 256]); return p; }
  /** highest roof (world y) of another building covering x,z (tile coords), or -1e9 */
  other(x, z, self, yTop) { const l = this.bins.get(Math.floor(x / 24) * 4096 + Math.floor(z / 24)); let m = -1e9; if (l) for (const j of l) { if (j === self) continue; const k = j * 4, b = this.bb; if (x < b[k] || z < b[k + 1] || x > b[k + 2] || z > b[k + 3]) continue; if ((this.d.base[j] + this.d.min[j]) * 0.05 > yTop) continue; const t = this.top(j); if (t > m && P.inside(x, z, this.ring(j))) m = t; } return m; }
  ring(j) { this._r ??= new Map(); let r = this._r.get(j); if (!r) this._r.set(j, r = this.raw(j, this.d.ring0[j])); return r; }
  ground(x, z) { return this.terrain ? this.terrain(x + this.ox, z + this.oz) : null; }
  /** full record, cached */
  get(i, classify = true) {
    let B = this.b[i]; if (B && (B.cls || !classify)) return B;
    if (!B) {
      const d = this.d, id = d.id[i], rings = []; for (let r = d.ring0[i]; r < d.ring0[i + 1]; r++) { let p = P.clean(this.raw(i, r)); if (p.length < 3) { if (r === d.ring0[i]) return null; continue; } const A = P.area(p); if ((A < 0) === (r === d.ring0[i])) p.reverse(); if (Math.abs(A) < 1.5 && r > d.ring0[i]) continue; rings.push(p); }
      const az = d.front[i] / 256 * Math.PI * 2, rd = d.rd[i] / 256 * Math.PI * (d.rt[i] === 6 ? 2 : 1), st = d.style[i];
      B = this.b[i] = { i, id, seed: id, s8: id & 255, rings, poly: rings[0], base: d.base[i] * 0.05, v0: d.min[i] * 0.05, H: Math.max(2.2, d.h[i] * 0.05), rh: d.rh[i] * 0.05, rt: d.rt[i], ru: [Math.cos(rd), Math.sin(rd)], style: st, wall: [d.wall[i * 3], d.wall[i * 3 + 1], d.wall[i * 3 + 2]], roof: [d.roof[i * 3], d.roof[i * 3 + 1], d.roof[i * 3 + 2]], fl: d.fl[i], flags: d.flags[i], fx: Math.cos(az), fz: Math.sin(az), cx: this.cx[i], cz: this.cz[i], house: HOUSE.has(st), g: 0 };
      B.area = Math.abs(P.area(B.poly)); if (B.v0 > B.H - 0.3) B.v0 = 0; if (B.rh < 0.5) { B.rt = 0; B.rh = 0; }
      B.r = (k) => hash(id, k); B.edges = [];
      rings.forEach((p, r) => { for (let k = 0; k < p.length; k++) { const a = p[k], b = p[(k + 1) % p.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-6; B.edges.push({ ax: a[0], az: a[1], dx: (b[0] - a[0]) / l, dz: (b[1] - a[1]) / l, L: l, r, k, n: p.length, cls: 's', gap: 99, clear: 0 }); } });
    }
    if (classify) { B.cls = true; const top = B.base + B.H;
      let best = null, bs = -1e9; for (const e of B.edges) { const nx = -e.dz, nz = e.dx, f = nx * B.fx + nz * B.fz; e.f = f; e.nx = nx; e.nz = nz;
        let cov = 0, m = -1e9, near = 0; const ns = e.L > 12 ? 5 : 3; for (let k = 0; k < ns; k++) { const s = e.L * (k + 0.5) / ns, x = e.ax + e.dx * s, z = e.az + e.dz * s, t = this.other(x + nx * 0.45, z + nz * 0.45, i, top); if (t > B.base + B.v0 + 1.5) { cov++; m = Math.max(m, t); } else if (this.other(x + nx * 2.3, z + nz * 2.3, i, top) > B.base + B.v0 + 2) near++; }
        if (cov / ns > 0.55) { e.cls = 'p'; e.clear = m - B.base; } else if (f > 0.72) e.cls = 'f'; else if (f < -0.72) e.cls = 'r'; else e.cls = 's'; if (near / ns > 0.5) e.gap = 2;
        if (e.r === 0 && e.cls === 'f') { const s = e.L * (0.4 + f) + ((e.ax + e.dx * e.L / 2 - B.cx) * B.fx + (e.az + e.dz * e.L / 2 - B.cz) * B.fz) * 0.35; if (s > bs) { bs = s; best = e; } } }
      if (!best) for (const e of B.edges) if (e.r === 0 && e.cls !== 'p' && e.L + e.f * 4 > bs) { bs = e.L + e.f * 4; best = e; }
      B.fe = best; if (best) { best.cls = 'f'; const x = best.ax + best.dx * best.L / 2 + best.nx * 1.5, z = best.az + best.dz * best.L / 2 + best.nz * 1.5, g = this.ground(x, z); if (g != null && !B.v0) B.g = Math.max(0, Math.min(B.H * 0.4, g - B.base)); } }
    return B;
  }
}
function excluded(list, x, z) { if (edgeDist(x, z) < -12) return true; for (const e of list) { const b = e.bb; if (x >= b[0] && x <= b[2] && z >= b[1] && z <= b[3] && P.inside(x, z, e.poly)) return true; } return false; }

/** Storey grid + the wall treatment that dominates the building (used alone by far LODs). */
export function spec(B) {
  if (B.spec) return B.spec; const r = B.r, H = B.H - B.v0, st = B.style, up = B.v0 > 0.5 || (B.flags & 1 && B.v0 > 0); let fl = B.fl || Math.max(1, Math.round(H / 3.2)), S;
  const mk = (o) => ({ kind: K.SASH, layer: L.brick_red, rgb: B.wall, frame: FR.WHITE, glass: 0, flags: 0, bay: 2.6, w: 1.1, h: 1.6, sill: 0.85, gf: 0, par: 0.35, ...o });
  const age = r(3);
  switch (st) {
    case 1: { const v = r(1), g = v < 0.3 ? 2 : v < 0.5 ? 1 : v < 0.65 ? 5 : v < 0.8 ? 3 : v < 0.93 ? 9 : 7, sp = r(2); S = mk({ kind: K.CURT, layer: L.metal_panel, frame: [FR.ALU, FR.GREY, FR.BLACK, FR.LGREY][r(4) * 4 | 0], glass: g, flags: sp < 0.72 ? F.GLASSSPAN : 0, bay: r(5) < 0.7 ? 1.5 : 1.35, win: [0, 0.14 + r(6) * 0.22, 1, 0.97], gf: 6.2, fh: 3.95, par: 1.4, fins: r(7) < 0.45, lobby: 1 }); break; }
    case 2: S = mk({ kind: K.CURT, layer: L.metal_panel, rgb: mixc(B.wall, [30, 29, 28], 0.7), frame: FR.BLACK, glass: r(1) < 0.6 ? 4 : 6, bay: 1.5, win: [0, 0.24, 1, 0.99], gf: 7, fh: 3.75, par: 1.2, fins: true, lobby: 1 }); break;
    case 3: { const v = r(1); const ly = stone(B.wall, r(8)); S = v < 0.4 ? mk({ kind: K.CURT, layer: ly, frame: FR.BRONZE, glass: r(2) < 0.5 ? 4 : 6, bay: 1.5, win: [0, 0.33, 1, 0.93], gf: 5, fh: 3.8, par: 1.1, lobby: 1 }) : v < 0.75 ? mk({ kind: K.CASE, layer: ly, frame: r(3) < 0.5 ? FR.BRONZE : FR.ALU, glass: 5, bay: 2.9, w: 1.75, h: 2.05, sill: 0.95, gf: 5, fh: 3.8, par: 1.1, lobby: 1, pier: 1.2 }) : mk({ kind: K.CASE, layer: ly, frame: FR.BRONZE, glass: 6, bay: 1.7, w: 1.05, h: 2.35, sill: 0.8, gf: 5.4, fh: 3.8, par: 1.1, lobby: 1, pier: 0.8 }); break; }
    case 4: { const v = r(1); S = mk({ kind: K.CONDO, layer: L.concrete, frame: v < 0.3 ? FR.ALU : v < 0.7 ? FR.GREY : v < 0.85 ? FR.WHITE : FR.BLACK, glass: r(2) < 0.35 ? 1 : r(2) < 0.6 ? 2 : r(2) < 0.75 ? 9 : r(2) < 0.9 ? 5 : 3, flags: F.HOME | F.SLABEDGE, bay: 1.35, win: [0, 0.08, 1, 1], gf: 5, fh: 2.95, par: 1.3, lobby: 1 }); break; }
    case 5: S = mk({ kind: K.SLIDE, layer: brick(B.wall), frame: r(3) < 0.6 ? FR.WHITE : FR.BRONZE, flags: F.HOME | F.SLABEDGE, bay: 3.6, w: 2.3, h: 1.45, sill: 0.85, gf: 3.8, fh: 2.75, par: 0.9, lobby: 1 }); break;
    case 11: S = mk({ kind: age < 0.75 ? K.SASH : K.CASE, layer: brick(B.wall, r(9) < 0.16), frame: [0, 1, 5, 6, 2][r(4) * 5 | 0], flags: F.HOME | F.SILL | (r(5) < 0.45 ? F.ARCH : 0) | F.AGED, bay: 1.85, w: 0.95, h: 1.75, sill: 0.8, gf: 4.1, fh: 3.35, par: 0.8 }); break;
    case 12: S = mk({ kind: K.FACTORY, layer: brick(B.wall), frame: r(4) < 0.6 ? FR.BLACK : FR.GREEN, flags: F.SILL | F.AGED | (r(5) < 0.4 ? F.ARCH : 0), bay: 4.2, w: 3.0, h: 2.45, sill: 0.8, gf: 4.4, fh: 4.0, par: 0.9 }); break;
    case 13: S = mk({ kind: K.PLAIN, layer: r(4) < 0.4 ? L.stucco : r(4) < 0.75 ? L.concrete_panels : L.metal_panel, bay: 6, gf: 0, fh: 5, par: 1.0, shed: 1 }); break;
    case 14: S = mk({ kind: r(4) < 0.6 ? K.CORR : K.PLAIN, layer: r(4) < 0.6 ? L.metal_panel : r(4) < 0.8 ? L.concrete_panels : L.brick_buff, bay: 6, gf: 0, fh: 6, par: 0.5, shed: 1 }); break;
    case 15: S = mk({ kind: r(4) < 0.35 && H > 7 ? K.SASH : K.CASE, layer: brick(B.wall), frame: r(5) < 0.5 ? FR.ALU : FR.WHITE, flags: F.SILL, glass: 5, bay: 2.4, w: 1.9, h: 2.0, sill: 0.95, gf: 0, fh: 3.8, par: 0.7, pier: 0.9 }); break;
    case 16: S = mk({ kind: K.LANCET, layer: stoneOrBrick(B.wall), frame: FR.BRONZE, flags: F.AGED, glass: 6, bay: 4.2, w: 1.7, h: Math.min(6.5, H * 0.62), sill: H * 0.2, gf: 0, fh: H, par: 0.4, pier: 0.6 }); fl = 1; break;
    case 18: S = mk({ kind: K.LEADED, layer: stone(B.wall, 0.1), frame: FR.CREAM, flags: F.AGED, glass: 6, bay: 3.2, w: 1.8, h: 2.0, sill: 0.9, gf: 0, fh: 3.7, par: 0.9, pier: 0.7 }); break;
    case 19: S = mk({ kind: K.CASE, layer: r(4) < 0.55 ? brick(B.wall) : r(4) < 0.8 ? L.concrete_panels : L.stucco, frame: r(5) < 0.7 ? FR.BLACK : FR.GREY, flags: F.HOME, glass: 0, bay: 2.6, w: 1.7, h: 2.0, sill: 0.45, gf: 0, fh: 3.0, par: 0.5 }); break;
    case 20: S = mk({ kind: K.PARK, layer: L.concrete, bay: 5.5, win: [0.04, 0.36, 0.96, 0.92], gf: 0, fh: 3.0, par: 1.0 }); break;
    case 21: S = mk({ kind: K.OPEN, layer: L.concrete, bay: 6, win: [0, 0.08, 1, 1], gf: 0, fh: 3.1, par: 0 }); break;
    case 7: S = mk({ kind: K.SASH, layer: brick(B.wall, r(9) < 0.1), frame: [0, 5, 1, 6, 7, 0][r(4) * 6 | 0], flags: F.HOME | F.SILL | F.AGED | (r(5) < 0.7 ? F.ARCH : 0), bay: 2.5, w: 0.95, h: 1.75, sill: 0.75, gf: 0, fh: 3.15, par: 0.45 }); break;
    case 8: S = mk({ kind: r(4) < 0.75 ? K.SASH : K.SIX, layer: brick(B.wall, r(9) < 0.06), frame: [0, 5, 1, 0, 6][r(4) * 5 | 0], flags: F.HOME | F.SILL, bay: 3.0, w: 1.15, h: 1.5, sill: 0.8, gf: 0, fh: 2.95, par: 0.45 }); break;
    case 9: S = mk({ kind: K.CASE, layer: brick(B.wall), frame: r(4) < 0.7 ? FR.WHITE : FR.BRONZE, flags: F.HOME | F.SILL, bay: 3.2, w: 1.3, h: 1.2, sill: 1.05, gf: 0, fh: 2.8, par: 0.4 }); break;
    case 10: S = mk({ kind: r(4) < 0.4 ? K.SIX : K.CASE, layer: brick(B.wall), frame: r(5) < 0.7 ? FR.WHITE : FR.BLACK, flags: F.HOME | F.SILL, bay: 3.0, w: 1.4, h: 1.45, sill: 0.8, gf: 0, fh: 2.9, par: 0.4 }); break;
    case 17: S = mk({ kind: K.PLAIN, layer: r(4) < 0.45 ? L.wood_planks : r(4) < 0.7 ? L.stucco : L.brick_red, sid: r(4) < 0.45, bay: 4, gf: 0, fh: 3, par: 0.15 }); break;
    case 22: S = mk({ kind: K.PLAIN, layer: L.metal_panel, bay: 6, gf: 0, fh: 5, par: 0 }); break;
    default: S = mk({ kind: r(4) < 0.5 ? K.CASE : K.SLIDE, layer: brick(B.wall), frame: [0, 2, 3, 1][r(5) * 4 | 0], flags: F.HOME | F.SILL, bay: 2.9, w: 1.55, h: 1.5, sill: 0.85, gf: B.flags & 2 ? 4.4 : 3.6, fh: 3.05, par: 0.8 });
  }
  // storeys: ground floor height, then n-1 equal upper floors
  if (B.flags & 2 && !B.house && !S.shed) S.gf = Math.max(S.gf, 4.2); if (up) { S.gf = 0; S.lobby = 0; } S.up = up;
  S.p = B.house && H > 3 ? { 7: 0.75, 8: 0.7, 9: 0.55, 10: 0.35, 17: 0, 19: 0.2 }[st] : 0; const g = B.g + S.p, Hh = H - g; if (Hh < 5 && S.gf) S.gf = 0; let fh0 = S.fh || 3.1; if (S.gf > 0 && Hh - S.gf < 2.4) S.gf = Hh < 6.6 ? Hh : S.gf;
  const rest = Hh - S.gf; let n = rest > 1.8 ? Math.max(1, Math.round(rest / fh0)) : 0; if (B.fl > 1 && !S.shed) { const m = B.fl - (S.gf > 0 ? 1 : 0); if (m > 0 && rest / m > fh0 * 0.8 && rest / m < fh0 * 1.35) n = m; }
  S.n = n; S.fh = n ? rest / n : Hh; S.g = g;
  S.misc = S.frame + S.glass * 16; if (!S.win) S.win = wrect(S.bay, S.fh, S.w, S.h, S.sill); return B.spec = S;
}
export function wrect(bay, fh, w, h, sill) { const hw = Math.min(0.47, w / bay / 2), y0 = Math.min(0.55, sill / fh); return [0.5 - hw, y0, 0.5 + hw, Math.min(0.955, y0 + h / fh)]; }
export function brick(c, painted) { if (painted) return L.brick_painted; const l = c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11, sat = Math.max(...c) - Math.min(...c); if (sat < 26 && l > 165) return L.brick_painted; if (l > 142) return L.brick_buff; if (c[0] - c[2] > 48 && l > 72) return L.brick_red; return l < 118 ? L.brick_brown : L.brick_red; }
export function stone(c, r) { const l = c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11, warm = c[0] - c[2]; if (l < 85) return L.granite_dark; if (warm > 34) return L.sandstone; return r < 0.45 ? L.limestone : r < 0.8 ? L.concrete_panels : L.concrete; }
export function stoneOrBrick(c) { const sat = Math.max(...c) - Math.min(...c); return sat > 40 && c[0] > c[2] + 30 ? brick(c) : L.limestone; }
/** flat-roof surface */
export function roofSpec(B) {
  const r = B.r(40), st = B.style; if (st === 4 && r < 0.22 || (st === 1 && r < 0.12) || (st === 19 && r < 0.12)) return [K.GREEN, L.grass, [104, 118, 70]];
  if (st === 14 || st === 13) return r < 0.55 ? [K.MEMB, L.concrete, [198, 198, 192]] : [K.GRAVEL, L.roof_gravel, [150, 146, 138]];
  if (B.house || st === 11) return r < 0.7 ? [K.TAR, L.roof_tar, [84, 82, 80]] : r < 0.85 ? [K.GRAVEL, L.roof_gravel, [140, 136, 128]] : [K.MEMB, L.concrete, [186, 186, 182]];
  return r < 0.5 ? [K.GRAVEL, L.roof_gravel, [158, 153, 143]] : r < 0.75 ? [K.MEMB, L.concrete, [190, 190, 186]] : [K.TAR, L.roof_tar, [98, 96, 93]];
}
