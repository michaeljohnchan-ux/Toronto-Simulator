/* Chinatown. Rows on Spadina from Sullivan to Baldwin on surveyed footprints with lidar heights; their shop fronts are the researched units of the storefronts module.
   Second landmark: the street itself: "Gateway" (Millie Chen and Warren Quigley, 1997; position from the City's Public Art and Monuments data), "Fowl Play" (Tom Burrows, 1997) and everything
   _chinatown_dress.js adds: stacked signs, stands, crates, barbecue windows, murals, the stone lions of the Hsin Kuang Centre. */
import { HB, Signs, fabric, flatRoof, glass, lodUpdate, paint, plain, shingle, terrainFor, THREE } from './_hoods_lib.js';
import { buildRow, rowFar, rowSolids } from './_hoods_street.js';
import { dress, dressUpdate, lion } from './_chinatown_dress.js';
import DATA from './_hoods_rows.js';
const X = -920, Z = -1090, rows = DATA.china, GX = -893.5, GZ = -1087;
// painted, rendered and clad fronts of the real street are mostly plain: brick, cream, grey, a few strong colours
const style = (r) => r[9].includes('Dragon City') ? { wall: 0xd9b9a6, trim: 0xb3261e } : r[9].includes('Chinatown Centre') ? { wall: 0xc9a48c, trim: 0x8c2a22 } : r[9].includes('You & Me') ? { wall: 0xc4c5c4, trim: 0x3a3c3f } : null;

/* ---- Gateway: two pairs of red posts beside the streetcar tracks, each post with a 3 m creature reaching in, so that a pair draws the old form of the character for gate.
   Phoenix, dragon, Monkey King and qilin, coloured fibreglass on steel. The drawing of the figures here is our own. */
function stroke(b, pts, r, z, d) {                                          // brush stroke of changing width, cut from a slab with rounded edges
  const cv = new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(p[0], p[1], 0)), false, 'centripetal'), n = Math.max(6, pts.length * 5), L = [], Q = []; for (let i = 0; i <= n; i++) { const t = i / n, p = cv.getPoint(t), T = cv.getTangent(t), k = t * (r.length - 1), a = Math.min(r.length - 2, k | 0), w = r[a] + (r[a + 1] - r[a]) * (k - a); L.push([p.x - T.y * w, p.y + T.x * w]); Q.push([p.x + T.y * w, p.y - T.x * w]); }
  slab(b, L.concat(Q.reverse()), z, d);
}
function slab(b, poly, z, d) { let A = 0; poly.forEach((p, i) => { const q = poly[(i + 1) % poly.length]; A += p[0] * q[1] - q[0] * p[1]; }); const s = new THREE.Shape((A < 0 ? poly.slice().reverse() : poly).map(p => new THREE.Vector2(p[0], p[1]))), g = new THREE.ExtrudeGeometry(s, { depth: d - .08, bevelEnabled: true, bevelThickness: .04, bevelSize: .035, bevelSegments: 1, steps: 1 }); b.add('gloss', g, new THREE.Matrix4().makeTranslation(0, 0, z - d / 2 + .04)); }
const disc = (x, y, r, n = 12) => Array.from({ length: n }, (_, i) => [x + Math.cos(i / n * 6.2832) * r, y + Math.sin(i / n * 6.2832) * r]);
const FIG = {
  phoenix(b) { stroke(b, [[1.15, .95], [1.6, 1.45], [2.05, 1.95], [2.3, 2.5]], [.12, .34, .2, .12], 0, .5); slab(b, disc(2.38, 2.62, .2), 0, .5); slab(b, [[2.5, 2.72], [2.98, 2.5], [2.52, 2.5]], 0, .3); for (const [x, y] of [[1.95, 3.05], [2.2, 3.18], [2.45, 3.1]]) stroke(b, [[2.33, 2.75], [(2.33 + x) / 2 - .05, 2.9], [x, y]], [.05, .035, .06], 0, .24);
    for (let i = 0; i < 6; i++) { const a = 1.35 + i * .3, l = 1.65 - Math.abs(i - 2) * .16; stroke(b, [[1.65, 1.5], [1.65 + Math.cos(a) * l * .55 - .1, 1.5 + Math.sin(a) * l * .62], [1.65 + Math.cos(a) * l - .15, 1.5 + Math.sin(a) * l]], [.09, .13, .03], (i & 1 ? .1 : -.1), .28); }
    for (const [x, y, u] of [[.1, .75, .25], [.15, .2, -.05], [.75, -.1, -.3], [1.35, .05, -.1]]) stroke(b, [[1.25, 1.05], [(1.25 + x) / 2, (1.05 + y) / 2 + u * .4], [x, y], [x + .25, y - .12]], [.1, .09, .12, .03], 0, .3); stroke(b, [[1.75, 1.25], [1.95, .7], [2.15, .5]], [.06, .04, .03], 0, .2); },
  dragon(b) { stroke(b, [[.1, .1], [.75, -.05], [1.35, .3], [1.3, .95], [.65, 1.3], [.45, 1.95], [1.0, 2.5], [1.75, 2.35], [2.2, 2.05]], [.05, .15, .22, .24, .25, .25, .24, .22, .2], 0, .5); slab(b, [[2.0, 2.3], [2.35, 2.45], [2.62, 2.2], [3.0, 2.12], [2.98, 1.9], [2.55, 1.92], [2.9, 1.72], [2.8, 1.6], [2.3, 1.68], [2.0, 1.85]], 0, .42);
    for (const d of [0, .22]) stroke(b, [[2.2, 2.35], [1.95 + d, 2.75], [1.6 + d, 2.95 + d * .4]], [.07, .05, .02], d ? .1 : -.1, .16); stroke(b, [[2.9, 2.05], [3.05, 2.4], [2.85, 2.65]], [.03, .025, .015], 0, .1); for (const [x, y, u, v] of [[.35, .28, -.1, .28], [1.62, .55, .3, .05], [1.55, 1.08, .28, .14], [.95, 1.42, .1, .26], [.18, 1.55, -.26, .05], [.2, 2.12, -.25, .14], [.65, 2.62, -.12, .26], [1.2, 2.72, .03, .27]]) slab(b, [[x - v * .6, y + u * .6], [x + u, y + v], [x + v * .6, y - u * .6]], 0, .2);
    for (const [x, y, u] of [[1.25, .5, 1], [.85, 2.25, 1]]) { stroke(b, [[x, y], [x + .45 * u, y - .35], [x + .85 * u, y - .15]], [.13, .09, .07], .12, .22); for (const k of [-.18, 0, .18]) stroke(b, [[x + .82 * u, y - .15], [x + 1.0 * u, y - .12 + k], [x + 1.12 * u, y - .2 + k * 1.4]], [.05, .035, .015], .12, .14); } },
  monkey(b) { stroke(b, [[1.35, .95], [1.5, 1.4], [1.62, 1.85]], [.24, .3, .24], 0, .5); slab(b, disc(1.75, 2.3, .28, 14), 0, .5); slab(b, disc(1.98, 2.24, .15), .05, .5); slab(b, disc(1.5, 2.36, .1), 0, .3); for (const s of [0, 1]) stroke(b, [[1.7, 2.55], [1.45 - s * .2, 2.95], [.95 - s * .25, 3.1 - s * .15], [.55 - s * .2, 2.85 - s * .2]], [.05, .04, .035, .015], s ? .1 : -.1, .12);
    stroke(b, [[1.35, 1.0], [1.85, .95], [2.05, .5], [2.35, .4]], [.2, .17, .12, .09], .1, .28); stroke(b, [[1.3, 1.0], [.95, .55], [1.05, .05], [1.35, -.02]], [.2, .15, .11, .09], -.1, .28); stroke(b, [[1.75, 1.85], [2.2, 1.6], [2.5, 1.85]], [.15, .11, .09], .14, .22); stroke(b, [[1.45, 1.85], [1.0, 1.75], [.8, 2.1]], [.15, .11, .09], -.14, .22);
    stroke(b, [[.15, 1.75], [1.6, 1.88], [3.0, 1.95]], [.055, .055, .055], .16, .13); for (const x of [.15, 2.95]) slab(b, disc(x, x < 1 ? 1.75 : 1.95, .1), .16, .2); stroke(b, [[1.2, .95], [.6, .85], [.25, 1.2], [.5, 1.5]], [.08, .06, .05, .03], 0, .14); stroke(b, [[.2, -.2], [.9, -.12], [1.7, -.22], [2.4, .12], [2.8, .0]], [.05, .16, .19, .16, .04], 0, .4); },
  qilin(b) { stroke(b, [[.6, 1.25], [1.2, 1.2], [1.85, 1.35]], [.27, .32, .29], 0, .5); stroke(b, [[1.75, 1.4], [2.15, 1.9], [2.2, 2.35]], [.28, .2, .17], 0, .46); slab(b, [[2.02, 2.5], [2.35, 2.6], [2.75, 2.38], [2.98, 2.18], [2.88, 2.02], [2.5, 2.1], [2.1, 2.08]], 0, .4); stroke(b, [[2.3, 2.55], [2.15, 2.9], [2.3, 3.15]], [.06, .045, .015], 0, .14); for (const y of [1.6, 1.95, 2.3]) stroke(b, [[2.0, y], [1.65, y + .18], [1.5, y + .42]], [.1, .08, .02], 0, .26);
    for (const [x, k, z] of [[.55, -.12, .12], [.85, .15, -.12], [1.75, .1, .12], [2.05, .42, -.12]]) { stroke(b, [[x, 1.15], [x + k, .72], [x + k * .4, .28]], [.15, .1, .075], z, .22); slab(b, [[x + k * .4 - .11, .14], [x + k * .4 + .16, .14], [x + k * .4 + .09, .32], [x + k * .4 - .08, .32]], z, .24); }
    for (const [x, y] of [[.05, 1.75], [.15, 2.15], [.45, 2.35]]) stroke(b, [[.5, 1.35], [(.5 + x) / 2 - .12, (1.35 + y) / 2], [x, y], [x + .2, y + .16]], [.11, .1, .08, .015], 0, .26); for (let i = 0; i < 4; i++) slab(b, [[.65 + i * .32, 1.48], [.75 + i * .32, 1.72], [.88 + i * .32, 1.5]], 0, .18); },
};
/** axis of the right-of-way (between the tracks) at north-south position z, and its heading */
const AX = (z) => -891.3 + (z + 1080) * .3106;
function gateway(b, z, h, l, r) { const a = -.2992; for (const [s, f] of [[-1, l], [1, r]]) { const c = Math.cos(a), n = -Math.sin(a), x = AX(z) + s * 3.62 * c, zz = z + s * 3.62 * -n, y = h(x, zz); b.at(x - GX, y, zz - GZ, -a, 1, () => {
  b.col(0x8d9094); b.cyl('stone', 0, -.4, 0, .19, .17, .75, 10); b.col(0xc4141c); b.cyl('gloss', 0, .3, 0, .15, .13, 9.35, 12); b.cyl('gloss', 0, 9.6, 0, .19, .12, .22, 12); b.push(new THREE.Matrix4().makeTranslation(-s * .1, 6.45, 0).multiply(new THREE.Matrix4().makeRotationY(s > 0 ? Math.PI : 0))); b.col(0xc8141c); FIG[f](b); b.pop(); for (const y of [6.6, 8.6]) b.beam('gloss', [0, y, 0], [-s * .55, y, 0], .09, .09); }); } }
/** two chickens of aluminium wire on poles in the median south of College */
function fowl(b, h) { for (const [s, z, o] of [[-1, -1640, 4.15], [1, -1640, 3.87]]) /* o: clear of the streetcars by .45 m */ { const x = AX(z) + s * o, y = h(x, z); b.at(x - GX, y, z - GZ, .3 + (s > 0 ? Math.PI : 0), 1, () => { b.col(0x9aa0a4); b.cyl('gloss', 0, -.2, 0, .1, .08, 6.9, 10); const P = [[-.9, 7.95, .06], [-.6, 7.85, .3], [-.1, 7.55, .5], [.4, 7.7, .42], [.65, 8.15, .2], [.72, 8.45, .17], [.9, 8.5, .06]], N = 8, q = (i, j) => { const [u, v, r] = P[i], a = j / N * 6.2832; return [u, v + Math.cos(a) * r, Math.sin(a) * r * .75]; };
  b.col(0xc3c8cb); for (let i = 0; i < P.length; i++) for (let j = 0; j < N; j++) { b.beam('gloss', q(i, j), q(i, j + 1), .022, .022, 3); if (i < P.length - 1) { b.beam('gloss', q(i, j), q(i + 1, j), .018, .018, 3); b.beam('gloss', q(i, j), q(i + 1, j + 1), .014, .014, 3); } } for (let i = 0; i < 5; i++) b.beam('gloss', [-.7, 7.9, 0], [-1.35 + i * .1, 8.0 + i * .22, (i % 2 - .5) * .15], .03, .03, 3); for (let i = 0; i < 4; i++) b.beam('gloss', [.62 + i * .06, 8.6, 0], [.6 + i * .08, 8.82 - Math.abs(i - 1.5) * .05, 0], .03, .03, 3); for (const k of [-.14, .14]) { b.beam('gloss', [0, 7.15, k], [.05, 6.7, k], .035, .035, 4); } }); } }

const rowsLandmark = {
  id: 'chinatown', name: 'Chinatown', x: X, z: Z, y: 0, near: 480, far: 5000,
  info: { built: '1960s onward', text: 'Toronto\'s downtown Chinatown moved west to Spadina after the first one was cleared for City Hall. Street signs here are in English and Chinese: 士巴丹拿道 is Spadina Avenue, 登打士西街 is Dundas Street West.' },
  hide: { building: rows.map(r => r[0]) }, solids: rowSolids(rows),
  async build(lib, ctx) {
    await terrainFor(ctx, [[-1040, -1400], [-900, -1090], [-800, -900], [-1040, -1000]]); const b = new HB(); b.lod = 60;
    buildRow(b, rows, { X, Z, signs: new Signs(lib, 4, 4, 1), seed: 11, style, murals: false, shopfronts: true });
    return b.build({ paint: paint(lib), plain: plain(lib), stone: plain(lib), fabric: fabric(lib), shingle: shingle(lib), roof: flatRoof(lib), glass: glass(ctx) });
  },
  update(dt, ctx, obj) { lodUpdate(ctx, obj, 60); },
  buildFar(lib) { return rowFar(rows, X, Z, style, 11).build({ plain: plain(lib) }); },
};
const street = {
  id: 'spadina-gateway', name: 'Gateway', x: GX, z: GZ, y: 0, near: 1000, far: 1000,
  info: { built: '1997', architect: 'Millie Chen and Warren Quigley', text: 'Two pairs of red posts in the streetcar right-of-way, north and south of Dundas. Phoenix, dragon, Monkey King and qilin reach in from the posts, and each pair forms an ancient script version of the Chinese character for gate.' },
  async build(lib, ctx) {
    const g = await dress(ctx, GX, GZ, ({ at, wall, blade, solid, uv, H }) => {
      const W = [1, 1, 1], big = (px, pz, nx, nz, up) => [at(0, px, H(px + nx, pz + nz), pz, nx, nz), up];
      { const [b, y] = big(-920.8, -1108.3, .953, -.303, 6); blade(b, 'dc', 0, y, 1.9, 8.6, .3); } { const [b, y] = big(-917.6, -1097.5, .953, -.303, 10.6); wall(b, 'dh', 0, y, 9, 2.6, .35); } { const [b, y] = big(-856, -901.6, .957, -.29, 10.2); wall(b, 'cc', 0, y, 10, 2.6, .35); }
      { const [b] = big(-936.6, -1354.4, -.293, -.956); b.quad([-6, .5, .04], [6, .5, .04], [6, 4.1, .04], [-6, 4.1, .04], W, uv.mural0); }        // LCBO, 337 Spadina, Baldwin Street side
      { const b = at(0, -870.4, H(-878, -1127), -1129.1, -.954, .299); b.quad([-6.9, 9.1, .05], [6.9, 9.1, .05], [6.9, 13.24, .05], [-6.9, 13.24, .05], W, uv.mural1); }
      { const nx = .953, nz = -.303, px = -970.4, pz = -1270.2, y = H(px + nx * 1.2, pz + nz * 1.2), b = at(1, px, y, pz, nx, nz); for (const s of [-1, 1]) { lion(b, s * 3.1, .95, s); solid(px, y, pz, nx, nz, s * 3.1 - .4, s * 3.1 + .4, .45, 1.45, 1.8); } }
    });
    const b = new HB(), h = ctx.heightAt; gateway(b, -1086, h, 'dragon', 'phoenix'); gateway(b, -1184, h, 'monkey', 'qilin'); fowl(b, h);
    const poles = b.build({ gloss: lib.mat({ vertexColors: true, roughness: .28 }), stone: plain(lib) }); g.add(poles);
    ctx.collision.removeKey('gateway'); ctx.collision.addSolids('gateway', [-1086, -1184].flatMap(z => [-1, 1].map(s => { const x = AX(z) + s * 3.46, q = z - s * 1.067, y = h(x, q); return { poly: [[x - .12, q - .12], [x + .12, q - .12], [x + .12, q + .12], [x - .12, q + .12]], y0: y - 1, y1: y + 9 }; })));
    return g;
  },
  update(dt, ctx, obj) { dressUpdate(ctx, obj); },
};
export default [rowsLandmark, street];
