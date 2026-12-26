// Strip kinds (mirrors pipeline/build_structures.py KIND) and shared dimensions.
export const K = { ROAD: 0, GARDINER: 1, MOTORWAY: 2, RAIL: 3, FOOT: 4, TRACK: 5, SUBWAY: 6, TRAM: 7, SKYWALK: 8, EMBED: 9, BLOOR: 10, HUMBER: 11, QUEEN: 12, BROCK: 13, LUZ: 14, GARRISON: 15, CHERRY: 16, LEASIDE: 17, GLEN: 18, MILLENNIUM: 19, CHERRY_S: 20, COMM: 21 };
export const THICK = { 0: 1.35, 1: 1.85, 2: 1.6, 3: 1.5, 4: .45, 5: 1.5, 6: 1.5, 7: 1.2, 8: .6, 9: 0, 10: .9, 11: .6, 12: 1.2, 13: 1.0, 14: .6, 15: .6, 16: .9, 17: .8, 18: .7, 19: .6, 20: .9, 21: .9 };
export const XQ = 50, YQ = 100, SHARED = 0, FREE = 1, GRADE = 2;
/** decode the strips of a tile pack into flat arrays: x,z,y (tile-local), tx,tz tangent, l,r extents, yl,yr edge heights, el,er edge type, e elevated, g lowest ground; per segment j -> j+1: m underside, sk skipped (deck: the ground draws it; track: street crossing, rails only) */
export const FILL = 0, SLAB = 1, GIRDERS = 2;
export function strips(p) {
  const out = []; if (!p.rn) return out; let o = 0;
  for (let i = 0; i < p.rn.length; i++) {
    const n = p.rn[i], s = { kind: p.rk[i], base: p.rb[i], n, w: p.rw[i] / 10, lanes: p.rl[i], ow: p.ro[i], d0: p.rd[i], end0: p.rf[i] & 1, end1: p.rf[i] >> 1 & 1, link: p.rf[i] >> 2 & 1, mway: p.rf[i] >> 3 & 1 };
    for (const k of ['x', 'y', 'z', 'tx', 'tz', 'l', 'r', 'yl', 'yr', 'g', 'd']) s[k] = new Float32Array(n); s.el = new Uint8Array(n); s.er = new Uint8Array(n); s.e = new Uint8Array(n); s.m = new Uint8Array(n); s.sk = new Uint8Array(n);
    for (let j = 0; j < n; j++, o++) {
      const a = p.sa[o] / 32767 * Math.PI, y = p.sy[o] / YQ; s.x[j] = p.sx[o] / XQ - 128; s.z[j] = p.sz[o] / XQ - 128; s.y[j] = y; s.tx[j] = Math.cos(a); s.tz[j] = Math.sin(a); s.l[j] = p.sl[o] / 10; s.r[j] = p.sr[o] / 10; s.yl[j] = y + p.dl[o] / 50; s.yr[j] = y + p.dr[o] / 50;
      s.el[j] = p.se[o] & 3; s.er[j] = p.se[o] >> 2 & 3; s.e[j] = p.se[o] >> 4 & 1; s.m[j] = p.se[o] >> 5 & 3; s.sk[j] = p.se[o] >> 7; s.g[j] = p.sg[o] / YQ; s.d[j] = j ? s.d[j - 1] + Math.hypot(s.x[j] - s.x[j - 1], s.z[j] - s.z[j - 1]) : 0;
    }
    out.push(s);
  }
  return out;
}
