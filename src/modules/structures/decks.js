import { strips, XQ, YQ, K } from './consts.js';
const TILE = 1024, C = 16;
/** Walkable / drivable surfaces of loaded tiles. Decks may poke over a tile edge, so queries look at the neighbours of an edge tile too. */
export class Decks {
  constructor() { this.t = new Map(); }
  add(tx, tz, p) {
    const S = strips(p), g = new Map(), put = (x0, z0, x1, z1, v) => { for (let i = Math.floor(x0 / C); i <= Math.floor(x1 / C); i++) for (let j = Math.floor(z0 / C); j <= Math.floor(z1 / C); j++) { const k = i * 512 + j; let a = g.get(k); if (!a) g.set(k, a = []); a.push(v); } };
    S.forEach((s, i) => { if (s.kind === K.EMBED) return; for (let j = 0; j < s.n - 1; j++) { if ((s.sk[j] || !s.e[j] && !s.e[j + 1]) && s.base !== K.TRACK && s.base !== K.SUBWAY) continue; const w = Math.max(s.l[j], s.r[j], s.l[j + 1], s.r[j + 1]); put(Math.min(s.x[j], s.x[j + 1]) - w, Math.min(s.z[j], s.z[j + 1]) - w, Math.max(s.x[j], s.x[j + 1]) + w, Math.max(s.z[j], s.z[j + 1]) + w, i * 4096 + j); } });
    const L = []; if (p.ly) for (let i = 0; i < p.ly.length; i += 3) { const v = []; for (let j = 0; j < 3; j++) v.push(p.lx[i + j] / XQ - 128, p.ly[i + j] / YQ, p.lz[i + j] / XQ - 128); put(Math.min(v[0], v[3], v[6]), Math.min(v[2], v[5], v[8]), Math.max(v[0], v[3], v[6]), Math.max(v[2], v[5], v[8]), -1 - L.length); L.push(v); }
    // stairs: a slope through the middle of the treads (they are drawn from the same lists: misc() in build.worker.js); decks of timber: their outline
    const W = []; if (p.tn) for (let i = 0, o = 0; i < p.tn.length; o += p.tn[i++]) for (let j = o; j < o + p.tn[i] - 1; j++) { const x0 = p.tx[j] / XQ - 128, z0 = p.tz[j] / XQ - 128, x1 = p.tx[j + 1] / XQ - 128, z1 = p.tz[j + 1] / XQ - 128, w = p.tw[i] / 20, y0 = p.ty[j] / YQ, y1 = p.ty[j + 1] / YQ; if (Math.hypot(x1 - x0, z1 - z0) < .05) continue; const rise = Math.abs(y1 - y0), up = .03 + (rise > .05 ? rise / Math.max(1, Math.min(60, Math.round(rise / .165))) / 2 : 0); put(Math.min(x0, x1) - w, Math.min(z0, z1) - w, Math.max(x0, x1) + w, Math.max(z0, z1) + w, -1 - (1 << 20) - W.length); W.push({ x0, z0, x1, z1, y0: y0 + up, y1: y1 + up, w }); }
    if (p.pn) for (let i = 0, o = 0; i < p.pn.length; o += p.pn[i++]) { if (p.pk[i] !== 2) continue; const r = []; let y = -1e9, a = 1e9, b = 1e9, c = -1e9, d = -1e9; for (let j = o; j < o + p.pn[i]; j++) { const X = p.px[j] / XQ - 128, Z = p.pz[j] / XQ - 128; r.push(X, Z); y = Math.max(y, p.py[j] / YQ); a = Math.min(a, X); b = Math.min(b, Z); c = Math.max(c, X); d = Math.max(d, Z); } put(a, b, c, d, -1 - (1 << 20) - W.length); W.push({ r, y }); }
    this.t.set(tx + '_' + tz, { S, g, L, W });
  }
  remove(tx, tz) { this.t.delete(tx + '_' + tz); }
  /** highest deck not above yRef + 2 m (any height when yRef is omitted), or null */
  deckAt(x, z, yRef = 1e9) {
    const tx = Math.floor(x / TILE), tz = Math.floor(z / TILE), fx = x - tx * TILE, fz = z - tz * TILE; let b = this._q(tx, tz, x, z, yRef, -1e9);
    const ex = fx < 90 ? -1 : fx > TILE - 90 ? 1 : 0, ez = fz < 90 ? -1 : fz > TILE - 90 ? 1 : 0; if (ex) b = this._q(tx + ex, tz, x, z, yRef, b); if (ez) b = this._q(tx, tz + ez, x, z, yRef, b); if (ex && ez) b = this._q(tx + ex, tz + ez, x, z, yRef, b); return b > -1e8 ? b : null;
  }
  _q(tx, tz, X, Z, yRef, best) {
    const T = this.t.get(tx + '_' + tz); if (!T) return best; const x = X - tx * TILE, z = Z - tz * TILE, a = T.g.get(Math.floor(x / C) * 512 + Math.floor(z / C)); if (!a) return best; const lim = yRef + 2;
    for (let q = 0; q < a.length; q++) {
      const v = a[q]; let y;
      if (v < -(1 << 20)) {
        const s = T.W[-1 - (1 << 20) - v]; if (s.r) { const r = s.r; let c = false; for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) if ((r[i + 1] > z) !== (r[j + 1] > z) && x < (r[j] - r[i]) * (z - r[i + 1]) / (r[j + 1] - r[i + 1]) + r[i]) c = !c; if (!c) continue; y = s.y; }
        else { const dx = s.x1 - s.x0, dz = s.z1 - s.z0, l2 = dx * dx + dz * dz, l = Math.sqrt(l2), t = ((x - s.x0) * dx + (z - s.z0) * dz) / l2; if (t < -.15 / l || t > 1 + .15 / l || Math.abs(-(x - s.x0) * dz + (z - s.z0) * dx) / l > s.w) continue; y = s.y0 + (s.y1 - s.y0) * Math.max(0, Math.min(1, t)); }
      } else if (v < 0) { const t = T.L[-1 - v], d = (t[5] - t[8]) * (t[0] - t[6]) + (t[6] - t[3]) * (t[2] - t[8]), u = ((t[5] - t[8]) * (x - t[6]) + (t[6] - t[3]) * (z - t[8])) / d, w = ((t[8] - t[2]) * (x - t[6]) + (t[0] - t[6]) * (z - t[8])) / d; if (!(u >= -.001 && w >= -.001 && u + w <= 1.001)) continue; y = t[1] * u + t[4] * w + t[7] * (1 - u - w); }
      else {
        const s = T.S[v >> 12], j = v & 4095, dx = s.x[j + 1] - s.x[j], dz = s.z[j + 1] - s.z[j], l2 = dx * dx + dz * dz; if (l2 < 1e-6) continue; const t = ((x - s.x[j]) * dx + (z - s.z[j]) * dz) / l2; if (t < -.03 || t > 1.03) continue;
        const l = Math.sqrt(l2), o = (-(x - s.x[j]) * dz + (z - s.z[j]) * dx) / l, L = s.l[j] + (s.l[j + 1] - s.l[j]) * t, R = s.r[j] + (s.r[j + 1] - s.r[j]) * t; if (o < -L - .05 || o > R + .05) continue;
        const c = s.y[j] + (s.y[j + 1] - s.y[j]) * t; y = o < 0 ? c + (s.yl[j] + (s.yl[j + 1] - s.yl[j]) * t - c) * Math.min(1, -o / Math.max(L, .1)) : c + (s.yr[j] + (s.yr[j + 1] - s.yr[j]) * t - c) * Math.min(1, o / Math.max(R, .1));
        if (s.base === K.TRACK || s.base === K.SUBWAY) y += .16; else if (!s.mway && s.base === K.ROAD && Math.abs(o) > s.w / 2 && ((o < 0 ? s.el[j] : s.er[j]) !== 0)) y += .16;
      }
      if (y <= lim && y > best) best = y;
    }
    return best;
  }
}
