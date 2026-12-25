// Commerce Court: West (I. M. Pei, 1972, stainless steel, 239 m), North (1931, Romanesque skyscraper with the carved bearded heads), East and South, and the courtyard with its fountain and elephants.
// Plans and heights: City 3D Massing 2026, 1 m lidar.
import { fin, S, K, F, rect, crect, inset, outset, plaza, doors, planter, bench, beacons, ellipse } from './_fin_kit.js';
const STEEL = 0xc9ccce, W = rect(-17.8, -34.9, 17.8, 34.9), G = 9, LS = 0xd3cab6;
const ribbon = S.curtain({ fh: 4.02, bay: 2.9, win: [0, .5, 1, .985], rgb: STEEL, layer: 'metal_brushed', solid: true, gl: 'grey', fr: 'ALU', seed: 61 });
const south = rect(-30.5, 50.4, 68, 74.2), east = rect(84.8, 10.3, 109, 74.6);
const low = (o) => S.curtain({ fh: 4.1, bay: 2.9, win: [0, .46, 1, .98], rgb: 0xcfcabd, layer: 'limestone', solid: true, gl: 'grey', fr: 'ALU', seed: 63, ...o });
const west = fin({
  id: 'commerce-court-west', name: 'Commerce Court West', x: 596.5, z: -634.3, seed: 13, foot: [W, south, east], solid: [[W, 247], [south, 36], [east, 70]],
  info: { built: '1972', architect: 'I. M. Pei & Partners with Page + Steele', height: 239, text: '57 storeys wrapped in embossed stainless steel. It was the tallest building in Canada until First Canadian Place opened in 1975.' },
  signs: [{ t: 'CIBC', u: 0, v: 35.2, y: 240.6, h: 4.2, face: 'S', color: 0xffffff }, { t: 'CIBC', u: 0, v: -35.2, y: 240.6, h: 4.2, face: 'N', color: 0xffffff }, { t: 'COMMERCE COURT WEST', u: 18.1, v: 0, y: 19.3, h: .6, face: 'E', color: 0xffffff }],
  lights: [[-21, -20, 17, 70, 24], [-21, 0, 17, 70, 24], [-21, 20, 17, 70, 24], [21, -18, 17, 70, 24], [21, 14, 17, 70, 24], [0, 39, 17, 60, 22], [0, -39, 17, 60, 22], [51, 22, 10.4, 30, 16, 0xcfe4ff], [36, 0, 13, 25, 16], [70, 40, 13, 25, 16]],
  make(T) {
    // lobby: 11 m of plate glass between the big steel piers
    T.wall(S.lobby({ fh: 11, bay: 2.9, win: [0, 0, 1, 1], gl: 'clear', fr: 'ALU', rgb: STEEL }), inset(W, 1.2), 5, 20); T.soffit(W, 20, { c: 0xe9e7e0 }); T.wall(S.plain(STEEL, 'metal_brushed'), W, 20, 22.6); T.wall(ribbon, W, 22.6, 236.4);
    T.wall(S.plain(STEEL, 'metal_brushed'), W, 236.4, 246.8); T.cap(W, 246, { c: 0x8b8b88 }); const p = crect(0, 0, 18, 44); T.wall(S.louvre({ rgb: 0xa9acae }), p, 246, 249.5); T.cap(p, 249.5);
    // column covers: 4 on the short faces, 7 on the long ones, flush steel verticals between the 11.6 m window spans
    T.edges(W).forEach((e) => { const n = e.L > 50 ? 6 : 3, Q = T.solid(STEEL, 'metal_brushed'); for (let k = 0; k <= n; k++) { const s = Math.min(e.L - .8, Math.max(.8, e.L * k / n)); Q.ebox(e, s - .8, s + .8, 5, 246.8, -1.2 * (T.far ? 0 : 1), .12, 0, 'kbt'); } });
    if (!T.far) T.bands(0xb4b7b9, W, Array.from({ length: 27 }, (_, i) => 22.6 + i * 8.04 + 1.98), .06, .05, 'metal_brushed'); beacons(T, W, 246.8);
    // South (5 storeys on columns) and East (14 storeys): pale stone bands
    T.wall(S.lobby({ fh: 6, bay: 2.9, rgb: 0xcfcabd, layer: 'limestone', fr: 'ALU' }), inset(south, 2.5), 4, 15.8); T.soffit(south, 15.8); T.wall(low(), south, 15.8, 36, { cap: true }); T.wall(S.lobby({ fh: 6, bay: 2.9, rgb: 0xcfcabd, layer: 'limestone', fr: 'ALU' }), inset(east, 2.5), 4, 15); T.soffit(east, 15); T.wall(low(), east, 15, 68.6, { cap: true });
    const ep = inset(east, 6); T.wall(S.louvre({ rgb: 0x9b9890 }), ep, 68.6, 72); T.cap(ep, 72); for (const [r, n, m] of [[south, 9, 2], [east, 2, 6]]) T.edges(r).forEach(e => { const k = e.L > 40 ? Math.max(n, m) : Math.min(n, m); for (let i = 0; i <= k; i++) { const s = Math.min(e.L - .6, Math.max(.6, e.L * i / k)); T.solid(0xcfcabd, 'limestone').ebox(e, s - .6, s + .6, 4, r === south ? 36 : 68.6, -1.2, .1, 0, 'kbt'); } });
    if (T.far) return;
    // granite courtyard, 14 m round fountain, benches under small trees
    const Y = G + .1, ring = (r, n = 40) => ellipse(51, 22, r, r, n); plaza(T, rect(17.8, -6, 84.8, 50.4), Y, 0xa59f95, 'granite_pavers'); T.wall(S.plain(0x8d8880, 'granite_dark'), ring(8.6), Y, Y + .5); T.cap(ring(8.6), Y + .5, { c: 0x8d8880, layer: 'granite_dark', kind: K.PAVER, holes: [ring(7.7).slice().reverse()] });
    T.cap(ring(7.7), Y + .36, { kind: K.SKYLIGHT, c: 0x6f97a3 }); T.column(0x9a958c, 51, 22, Y, Y + .9, 1.6, 'granite_dark', 24, 1.9); for (let i = 0; i < 14; i++) { const a = i / 14 * 6.283; T.strut(0xe6f1f5, [51 + Math.cos(a) * 1.4, Y + .9, 22 + Math.sin(a) * 1.4], [51 + Math.cos(a) * 2.6, Y + 1.7, 22 + Math.sin(a) * 2.6], .05, 'metal_panel'); T.strut(0xe6f1f5, [51 + Math.cos(a) * 2.6, Y + 1.7, 22 + Math.sin(a) * 2.6], [51 + Math.cos(a) * 4.4, Y + .4, 22 + Math.sin(a) * 4.4], .05, 'metal_panel'); }
    for (const [u, v] of [[28, 6], [28, 38], [74, 6], [74, 38]]) { planter(T, u - 4, v - 1.6, u + 4, v + 1.6, Y, .5, 0x8d8880); bench(T, u, v + 2.6, Y, 5); } doors(T, 16.6, 0, 'E', G, 4, 0xb9bcbe); doors(T, -16.6, 0, 'W', G - .6, 4, 0xb9bcbe); doors(T, 0, -33.7, 'N', G, 2, 0xb9bcbe);
  },
  extra(lib, ctx, g, far) { if (!far) g.add(elephants(lib)); },
});
function elephants({ THREE, MeshBuilder, mat }) {
  const b = new MeshBuilder(), sp = new THREE.SphereGeometry(1, 14, 10), M = (x, y, z, sx, sy, sz, rz = 0, ry = 0) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, rz)), new THREE.Vector3(sx, sy, sz));
  for (const [u, v, a, s] of [[36, 26, .5, 1.15], [33, 30.5, .3, .62], [40.5, 30, .9, .5]]) b.at(u, G + .1, v, a, s, () => {
    b.add('br', sp, M(0, 1.75, 0, 1.45, .95, .82)).add('br', sp, M(-.8, 1.6, 0, .85, .85, .78)).add('br', sp, M(1.6, 2.35, 0, .72, .72, .55)); for (const x of [-.95, .85]) for (const z of [-.42, .42]) b.cyl('br', x, 0, z, .24, .27, 1.4, 10);
    for (const z of [-1, 1]) { b.add('br', sp, M(1.3, 2.3, z * .72, .5, .68, .09, .1, z * -.5)); b.beam('br', [2.05, 1.95, z * .24], [2.6, 1.75, z * .34], .09, .09, 6); } const t = [[2.1, 2.2], [2.45, 1.7], [2.5, 1.15], [2.45, .65], [2.65, .35]]; for (let i = 0; i < 4; i++) b.beam('br', [t[i][0], t[i][1], 0], [t[i + 1][0], t[i + 1][1], 0], .34 - i * .06, .34, 8); b.beam('br', [-1.5, 2, 0], [-1.7, 1, 0], .07, .07, 5);
  });
  return b.build({ br: mat({ color: 0x4d3a2a, metalness: .85, roughness: .45 }) });
}
// ---- Commerce Court North, 1931: 34 storeys of Queenston-coloured limestone, set back at the 7th, 23rd, 31st and 32nd floors
const N0 = [[-22.8, -16.7], [22.4, -16.7], [22.4, 34], [-22.8, 34]], N1 = rect(-20.3, -13.6, 20.2, 13.6), N2 = [[-16.4, -9.2], [-13.9, -9.2], [-13.9, -13.5], [13.8, -13.5], [13.8, -9.2], [16.4, -9.2], [16.4, 8.8], [13.8, 8.8], [13.8, 13.6], [-13.9, 13.6], [-13.9, 8.8], [-16.4, 8.8]],
  N3 = rect(-13.9, -13.5, 13.8, 13.6), N4 = [[-12.6, -9], [-13.6, -9], [-13.6, 9.1], [-12.6, 9.1], [-12.6, 12.6], [-9.1, 12.6], [-9.1, 13.6], [8.9, 13.6], [8.9, 12.6], [12.4, 12.6], [12.4, 9.1], [13.4, 9.1], [13.4, -8.9], [12.4, -8.9], [12.4, -12.4], [8.9, -12.4], [8.9, -13.5], [-9.1, -13.5], [-9.1, -12.4], [-12.6, -12.4]],
  N5 = [[-12.6, -12.4], [-7.7, -12.4], [-7.7, -11], [7.6, -11], [7.6, -12.4], [12.4, -12.4], [12.4, -7.6], [11, -7.6], [11, 7.8], [12.4, 7.8], [12.4, 12.6], [7.6, 12.6], [7.6, 11.2], [-7.7, 11.2], [-7.7, 12.6], [-12.6, 12.6], [-12.6, 7.8], [-11.2, 7.8], [-11.2, -7.6], [-12.6, -7.6]], N6 = rect(-11.2, -11, 11, 11.2), N7 = rect(-9.75, -9.6, 9.6, 9.7), N8 = rect(-9, -8.9, 8.8, 9);
const pw = (o) => S.punched({ fh: 3.7, bay: 1.95, win: [.24, .2, .76, .88], rgb: LS, layer: 'limestone', flags: 0, gl: 'grey', fr: 'BRONZE', seed: 71, ...o }), st = S.plain(LS, 'limestone');
const north = fin({
  id: 'commerce-court-north', name: 'Commerce Court North', x: 632.5, z: -689.3, seed: 29, foot: [N0], solid: [[N0, 44], [N2, 120]],
  info: { built: '1931', architect: 'Darling and Pearson; York and Sawyer', height: 145, text: 'Head office of the Canadian Bank of Commerce and the tallest building in the British Empire until 1962. Sixteen bearded heads (Courage, Observation, Foresight and Enterprise) look out from the 32nd-floor gallery.' },
  signs: [{ t: 'THE CANADIAN BANK OF COMMERCE', u: 0, v: -17.1, y: 26.4, h: .8, face: 'N', color: 0x6b5a3c, glow: .1, font: 'Georgia, serif', ls: 5 }], lights: [[0, -21, 14, 90, 24], [-14, -21, 13, 40, 18], [14, -21, 13, 40, 18], [0, -17, 106, 160, 26], [0, 17, 106, 160, 26], [-18, 0, 106, 160, 26], [18, 0, 106, 160, 26]],
  make(T) {
    T.wall(S.plain(0xb9ad98, 'limestone'), N0, 4, G + 1.2); T.wall((i, e) => Math.abs(e.dz) < .1 && e.az < 0 ? st : pw({ fh: 14, bay: 4.6, win: [.24, .1, .76, .92], flags: F.ARCH }), N0, G + 1.2, 25); T.wall(pw({ fh: 3.7 }), N0, 25, 44.2, { cap: true });
    const e = T.edge([-22.8, -16.7], [22.4, -16.7]); for (const s of [3.2, 8.4, 32.6, 37.8]) T.panel(pw({ fh: 14, bay: 4, win: [.2, .1, .8, .95], flags: F.ARCH }), e, s, s + 4, 11, 25, .03, { nx: 1, ny: 1 });
    T.wall(pw(), N1, 44.2, 48.4, { cap: true }); const mr = rect(-10.6, 17.3, 10.4, 28.6); T.wall(st, mr, 44.2, 51, { cap: true });
    T.wall(pw(), N2, 48.4, 104); T.cap(N2, 104, { c: LS, layer: 'limestone' }); T.wall(pw(), N3, 104, 111.4); T.cap(N3, 111.4, { c: LS, layer: 'limestone' }); T.wall(S.punched({ fh: 4, bay: 2.3, win: [.2, 0, .8, .9], rgb: LS, layer: 'limestone', flags: F.ARCH, gl: 'dark' }), N4, 111.4, 115.2, { cap: { c: LS, layer: 'limestone' } });
    T.wall(pw({ fh: 5.3, bay: 2.5, win: [.22, .1, .78, .92], flags: F.ARCH }), N5, 115.2, 126, { cap: { c: LS, layer: 'limestone' } }); T.wall(pw({ fh: 9, bay: 3.7, win: [.24, .08, .76, .9], flags: F.ARCH }), N6, 126, 135, { cap: { c: LS, layer: 'limestone' } });
    T.wall(st, N7, 135, 140.4, { cap: { c: LS, layer: 'limestone' } }); T.wall(pw({ fh: 8, bay: 3.6, win: [.2, .06, .8, .88], flags: F.ARCH, gl: 'dark' }), N8, 140.4, 148.4); T.loft(S.plain(0x6e9a87, 'roof_copper'), outset(N8, .3), rect(-1.7, -1.7, 1.6, 1.7), 148.4, 151.2); T.column(0x6e9a87, 0, 0, 151, 152.6, 1.6, 'roof_copper', 12);
    // buttress piers climbing the setbacks, corbel tables
    const Q = T.solid(0xdbd2be, 'limestone'); for (const [r, y0, y1, n] of [[N2, 48.4, 104, 9], [N0, 25, 44.2, 9], [N6, 126, 135, 6], [N8, 140.4, 148.4, 5]]) T.edges(r).forEach(E => { if (E.L < 10) return; const m = Math.round(E.L / (r === N0 || r === N2 ? 3.9 : 3.7)); for (let k = 0; k <= m; k++) { const s = Math.min(E.L - .4, Math.max(.4, E.L * k / m)); if (!T.far || k % 2 === 0) Q.ebox(E, s - .4, s + .4, y0, y1 + .8, 0, .35, 0, 'kb'); } });
    for (const [r, y] of [[N0, 43.6], [N0, 25], [N2, 103.4], [N3, 110.8], [N4, 114.7], [N5, 125.3], [N6, 134.4], [N8, 148]]) T.bands(0xdbd2be, r, [y], .7, .4, 'limestone'); beacons(T, [N8[0], N8[2]], 149);
    if (T.far) return; plaza(T, rect(-9, -20, 9, -16.7), G + .15, 0xb3aa99, 'limestone');
    // King Street portal: three receding orders of the great round arch
    for (let o = 0; o < 4; o++) { const r = 5.4 - o * .55, d = .9 - o * .24, n = 16, c = o % 2 ? 0xc4b99f : 0xdfd6c2; for (const s of [-1, 1]) T.box(c, s * r - .28, -16.7 - d, s * r + .28, -16.7, G, 18.4, 'limestone'); for (let k = 0; k < n; k++) { const a = Math.PI * k / n, b = Math.PI * (k + 1) / n; T.strut(c, [Math.cos(a) * r, 18.4 + Math.sin(a) * r, -16.7 - d / 2], [Math.cos(b) * r, 18.4 + Math.sin(b) * r, -16.7 - d / 2], .56, 'limestone'); } }
    T.panel(S.shop({ fh: 4, bay: 2.4, fr: 'BRONZE', rgb: 0x5b472c }), e, 19.2, 26, G + .15, 13.6, .05); T.panel(pw({ fh: 8, bay: 6.8, win: [.02, .02, .98, .98], flags: F.ARCH, rgb: 0x7a6748 }), e, 19.2, 26, 13.6, 22.6, .05, { nx: 1, ny: 1 }); doors(T, 0, -16.8, 'N', G + .15, 2, 0x6d5530);
  },
  extra(lib, ctx, g, far) { g.add(heads(lib, far)); },
});
/** the 32nd-floor heads, four a side, each about 7 m tall with the long squared beard */
function heads({ THREE, MeshBuilder, mat }, far) {
  const b = new MeshBuilder(), sp = new THREE.SphereGeometry(1, far ? 7 : 14, far ? 5 : 10), M = (x, y, z, a, c, d, rx = 0) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, 0, 0)), new THREE.Vector3(a, c, d));
  for (let s = 0; s < 4; s++) for (let i = 0; i < 4; i++) { const o = (i - 1.5) * 5.4, a = s * Math.PI / 2, d = 13.7; b.at(Math.cos(a) * o + Math.sin(a) * d, 104, -Math.sin(a) * o + Math.cos(a) * d, a, 1, () => {
    b.box('st', 0, 0, .1, 2.5, 3.6, 1.3).box('st', 0, 3.4, .1, 2.2, 1.4, 1.1).add('st', sp, M(0, 5, .25, 1.15, 1.55, 1.05)).box('st', 0, 6.3, .1, 2.5, 1.2, 1.5); if (far) return;
    for (let k = -2; k <= 2; k++) b.cyl('st', k * .48, .1, .78, .2, .25, 4, 7); b.box('st', 0, 4.55, 1.05, .34, 1, .5).box('st', 0, 5.45, .98, 1.7, .28, .5).box('st', 0, 4.15, 1.05, 1.35, .3, .4); for (const k of [-1, 1]) { b.add('st', sp, M(k * .48, 5.12, 1.12, .24, .15, .16)).box('st', k * 1.15, 3.6, .3, .35, 2.6, .9).add('st', sp, M(k * .62, 4.5, .9, .32, .28, .28)); } b.box('st', 0, 7.4, .1, 2.8, .4, 1.8);
  }); }
  return b.build({ st: mat({ color: 0xd3cab6, roughness: .92 }) });
}
export default [west, north];
