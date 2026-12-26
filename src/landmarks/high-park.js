/* High Park: Colborne Lodge (1837) on its rise above the lake; the Maple Leaf flower bed with its round beds and the reedy east edge of Grenadier Pond with the mapped fishing deck. */
import { HB, plain, glass, leaves, clump, facade, hip, farPrisms, rel, rect, mulberry, terrainFor } from './_hoods_lib.js';
import S from './_hoods_sites.js';
const LX = -5879.6, LZ = 351.6, A = -.335, G = 15.3, WH = 0xf0eadb, SH = 0x5e564c;   // lodge: long axis runs north-south, front to the lake
const MAIN = rect(LX + 1.2, LZ + 3.2, 11, 9.6, A), BACK = rect(LX - 1.6, LZ - 5.4, 9, 8.2, A), LODGE = [[-5882.2, 340.7], [-5888.8, 343], [-5883, 360.3], [-5878, 363.1], [-5872.3, 361.4], [-5869.8, 355.9], [-5872.4, 347.3], [-5876.2, 348.5], [-5878.8, 341.1]];
const lodge = {
  id: 'colborne-lodge', name: 'Colborne Lodge', x: LX, z: LZ, y: 0, near: 450, far: 3000, hide: { building: [LODGE], tree: [LODGE] },
  info: { built: '1837', architect: 'John George Howard', text: 'Regency cottage of John and Jemima Howard, who gave the city the land for High Park in 1873. It had one of the first indoor bathrooms in Toronto.' },
  solids: [{ poly: MAIN, y0: 13, y1: 20 }, { poly: BACK, y0: 13, y1: 20 }],
  async build(lib, ctx) {
    await terrainFor(ctx, [[LX, LZ]]); const b = new HB(), P = p => rel(p, LX, LZ), o = { frame: 0xf7f3e8, reveal: WH, rk: 'stucco', d: .16, lit: () => .3, stone: WH };
    b.col(WH); facade(b, 'stucco', P(MAIN), G - 1.6, G + 3.5, { ...o, bay: 3.2, op: (s, h, i, j, n) => [j === n >> 1 && !(i & 1) ? { x: s / 2 - .55, y: 1.62, w: 1.1, h: 2.35, kind: 'door', frame: 0x3b4a3c } : { x: s / 2 - .7, y: 2.0, w: 1.4, h: 2.3, kind: 'grid', nx: 2, ny: 3 }] }); b.col(WH, .97); facade(b, 'stucco', P(BACK), G - 1.6, G + 4.6, { ...o, bay: 3, op: (s) => [{ x: s / 2 - .5, y: 2.1, w: 1, h: 1.7, kind: 'sash' }] });
    b.col(SH); hip(b, 'shingle', P(MAIN), G + 3.5, G + 6.4, .5, .5); hip(b, 'shingle', P(BACK), G + 4.6, G + 7, .4, .5);
    // veranda on three sides: deck, trellis posts, low roof
    b.at(1.2, G, 3.2, -A, 1, () => { const w = 5.5, d = 4.8, v = 2.1; b.col(0x9a8f7d); b.box('plain', 0, -.9, v / 2, (w + v) * 2, 1.02, d * 2 + v); const post = (x, z) => { b.col(WH); b.box('plain', x, .1, z, .13, 2.6, .13); for (const s of [-.25, .25]) b.beam('plain', [x, 2.15, z], [x + s, 2.65, z], .05); }; for (let x = -w - v + .2; x <= w + v; x += (2 * (w + v) - .4) / 7) post(x, d + v - .2); for (const s of [-1, 1]) for (let z = -d + .4; z < d + v - 1; z += 2.1) post(s * (w + v - .2), z);
      b.col(SH, 1.1); const y0 = 2.7, y1 = 3.45, a = w + v + .25, e = d + v + .25; b.quad('shingle', [-a, y0, e], [a, y0, e], [w, y1, d], [-w, y1, d]); b.quad('shingle', [a, y0, e], [a, y0, -d], [w, y1, -d], [w, y1, d]); b.quad('shingle', [-a, y0, -d], [-a, y0, e], [-w, y1, d], [-w, y1, -d]); b.col(WH); b.box('plain', 0, y0 - .2, e - .1, a * 2, .2, .1); for (const s of [-1, 1]) b.box('plain', s * (a - .1), y0 - .2, (e - d) / 2, .1, .2, e + d);
      // three tall chimneys with paired pots
      for (const [x, z, h] of [[-2.6, -.4, 9.1], [2.6, -.4, 9.1], [-2.4, -7.6, 9.6]]) { b.col(0xc9b48f); b.box('stucco', x, 3.6, z, 1.05, h - 3.6, .75); b.col(0xb29c78); b.box('stucco', x, h - .3, z, 1.3, .3, 1); b.box('stucco', x, 6.2, z, 1.25, .2, .95); b.col(0xa65f40); for (const s of [-.27, .27]) b.cyl('plain', x + s, h, z, .16, .12, .7, 8); } });
    return b.build({ stucco: lib.mat({ pbr: 'stucco', scale: 2, vertexColors: true }), shingle: lib.mat({ pbr: 'roof_shingles', scale: 2, vertexColors: true }), plain: plain(lib), glass: glass(ctx) });
  },
  buildFar: (lib) => farPrisms(lib, LX, LZ, [[MAIN, 14, G + 5, 0xcfc8b6, SH], [BACK, 14, G + 6, 0xcfc8b6, SH]]),
};
const PX = -6427, PZ = 70, WATER = 1.2;
const LEAF = [[-6424, 52.2], [-6424.3, 50.5], [-6428.1, 47.2], [-6427.3, 49.2], [-6430.2, 49.1], [-6434.3, 51.2], [-6430.5, 53.6], [-6432.9, 55], [-6431.9, 55.8], [-6433.6, 59.1], [-6430.1, 58.8], [-6430, 60.3], [-6426.9, 58.2], [-6426.7, 62.3], [-6424.1, 61], [-6423.6, 60], [-6422.4, 60.5], [-6422.2, 57.7], [-6420.1, 58.6], [-6421.2, 54.1], [-6423.6, 52.8], [-6421.4, 50.8], [-6421.8, 50.3]];
const BEDS = [[-6426.3, 74.5], [-6437.5, 71.8], [-6429, 36.5], [-6418, 39.1], [-6411.3, 64.7], [-6408.9, 53.8], [-6444.1, 45.9], [-6446.9, 56.6]], PIER = [[-6384.4, 170.9], [-6386.2, 174], [-6388.2, 178.8], [-6386.1, 184.7], [-6377.5, 188.4], [-6371.5, 186.7], [-6368.9, 181.6], [-6368.4, 178.7]];
const inPoly = (x, z, p) => { let r = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i][1] > z) !== (p[j][1] > z) && x < (p[j][0] - p[i][0]) * (z - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) r = !r; return r; };
const park = {
  id: 'high-park', name: 'High Park: Maple Leaf and Grenadier Pond', x: PX, z: PZ, y: 0, near: 500, far: 2500, hide: { tree: [LEAF, PIER], furniture: [LEAF, PIER] },
  info: { built: '1876', text: 'A giant maple leaf planted in flowers on the slope above Grenadier Pond.' }, floors: [{ poly: PIER, y: WATER + .75 }],
  async build(lib, ctx) {
    await terrainFor(ctx, [[PX, PZ], [-6500, 0], [-6360, 180]]); const b = new HB(), R = mulberry(12), H = (x, z) => ctx.heightAt(x, z) + .17;
    const bed = (p, cols, step, edge) => { const Q = HB.ccw(rel(p, PX, PZ)), y = Math.max(...p.map(q => H(...q))) + .16, x = p.map(q => q[0]), z = p.map(q => q[1]); b.col(0x4b7a36); b.prism('plain', Q, y - 1, y, { cap: false }); b.col(0x3d2c1f); b.cap('plain', Q, y); b.col(edge); Q.forEach((a, i) => { const c = Q[(i + 1) % Q.length]; b.beam('plain', [a[0], y + .04, a[1]], [c[0], y + .04, c[1]], .16, .2); });
      for (let u = Math.min(...x); u < Math.max(...x); u += step) for (let v = Math.min(...z); v < Math.max(...z); v += step) { const X = u + R() * step, Z = v + R() * step; if (inPoly(X, Z, p)) { const s = .2 + R() * .1, a = R() * 3.14, c = Math.cos(a) * s, q = Math.sin(a) * s, g = X - PX, h = Z - PZ; b.col(cols[Math.floor(R() * cols.length)], .75 + R() * .5); b.quad('leaf', [g - c, y + .16 + R() * .1, h - q], [g + q, y + .16, h - c], [g + c, y + .2 + R() * .08, h + q], [g - q, y + .16, h + c], [[0, 0], [1, 0], [1, 1], [0, 1]]); } } };
    bed(LEAF, [0xc4161c, 0xd8232a, 0xb01217, 0xe03a34], .2, 0xe9e4da); for (const [x, z] of BEDS) bed(Array.from({ length: 14 }, (_, i) => [x + Math.cos(i / 14 * 6.283) * 1.7, z + Math.sin(i / 14 * 6.283) * 1.7]), [0xf4c430, 0xf2ede0, 0xe87a2a], .3, 0x4b7a36);
    // pond edge: stones at the waterline and cattail reeds, leaving gaps where people come down to the water
    const p = S.pond; for (let i = 0; i < p.length - 1; i++) { const [ax, az] = p[i], [bx, bz] = p[i + 1], l = Math.hypot(bx - ax, bz - az); let nx = (bz - az) / l, nz = -(bx - ax) / l; if (ctx.heightAt((ax + bx) / 2 + nx * 9, (az + bz) / 2 + nz * 9) > ctx.heightAt((ax + bx) / 2 - nx * 9, (az + bz) / 2 - nz * 9)) { nx = -nx; nz = -nz; }   // n points to the water
      for (let d = 0; d < l; d += .9) { const x = ax + (bx - ax) * d / l, z = az + (bz - az) * d / l, gap = Math.sin(x * .11 + z * .07) > .45; if (gap ? R() < .85 : R() < .25) { const s = .3 + R() * .45; b.col(0x8d8a82, .7 + R() * .5); b.box('stone', x - PX + (R() - .5) * .7, WATER - .35, z - PZ + (R() - .5) * .7, s * 1.5, .4 + s * .55, s, R() * 6); }
        if (!gap) for (let k = 0; k < 5; k++) { const o = .3 + R() * 2.6, X = x + nx * o + (R() - .5) - PX, Z = z + nz * o + (R() - .5) - PZ, h = 1.3 + R() * 1.1, a = R() * 6.28, c = Math.cos(a) * .035, q = Math.sin(a) * .035, t = (R() - .5) * .5; for (let m = 0; m < 2; m++) { const e = (m - .5) * .5 + t; b.col([0x6f8a3a, 0x8a9a4a, 0x5a7a32, 0xa39a5a][Math.floor(R() * 4)]); b.tri('reed', [X - c, WATER - .3, Z - q], [X + c, WATER - .3, Z + q], [X + e, WATER + h, Z + e * .6]); } if (R() < .3) { b.col(0x5a3820); b.beam('plain', [X + t * .4, WATER + h * .8, Z], [X + t * .45, WATER + h * .8 + .22, Z], .05, .05, 5); } } } }
    // timber deck over the pond on its mapped outline
    { const Q = HB.ccw(rel(PIER, PX, PZ)), y = WATER + .75; b.col(0x8a7558); b.prism('wood', Q, y - .28, y, { cap: 'wood', floor: 'wood' }); Q.forEach((a, i) => { const c = Q[(i + 1) % Q.length], l = Math.hypot(c[0] - a[0], c[1] - a[1]); b.col(0x5e4c38); b.beam('wood', [a[0], -.6, a[1]], [a[0], y, a[1]], .22); if (Q[i][1] + PZ < 175 && c[1] + PZ < 182) return; const n = Math.max(1, Math.round(l / 1.8)); for (let k = 0; k <= n; k++) { const t = k / n, x = a[0] + (c[0] - a[0]) * t, z = a[1] + (c[1] - a[1]) * t; b.box('wood', x, y, z, .1, 1.07, .1); } for (const h of [.4, .72, 1.07]) b.beam('wood', [a[0], y + h, a[1]], [c[0], y + h, c[1]], .07); }); }
    return b.build({ plain: plain(lib), leaf: leaves(ctx), stone: lib.mat({ pbr: 'rock', scale: 2, vertexColors: true }), wood: lib.mat({ pbr: 'wood_planks', scale: 2, vertexColors: true }), reed: lib.mat({ vertexColors: true, roughness: .8, side: 2 }) });
  },
  buildFar(lib) { const y = lib.ctx.heightAt(-6427, 55) + .4; return farPrisms(lib, PX, PZ, [[LEAF, y - 1, y, 0xa8181c, 0xc4161c], [PIER, 1.6, 1.95, 0x6e5c46, 0x8a7558]]); },
};
export default [lodge, park];
