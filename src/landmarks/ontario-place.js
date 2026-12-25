import { WB, THREE, kit, rect, ring, corridor, rel, yawOf, nightLights, ground, rampY, rng } from './_waterfront_lib.js';
// Ontario Place (Eberhard Zeidler, 1971): Cinesphere, five pods, bridges. Plan from Overture parts, heights from the 1 m lidar.
const O = [-2470, 1610], AX = Math.atan2(23.6, 99.3), U = [Math.sin(AX), Math.cos(AX)], ROT = yawOf(U[1], -U[0]);  // pods hang on the bridge axis; local z = along the bridge
const PODS = [[-2480.3, 1590.8], [-2523.4, 1601.4], [-2470.1, 1631.4], [-2429.9, 1620.7], [-2387.6, 1611.2]];
const CINE = [-2478.4, 1693.1], CR = 18.4, CY = 9.05, DECK = 11;
const W = 'white', TR = 'g:#eef0ef', STEEL = 'g:#e4e7e6';
const H = 18.9;      // centre -> pod corner (13.35 * sqrt2)
const pod = (b, x, z, i) => b.at(x - O[0], 0, z - O[1], ROT, 1, () => {
  // corners lie on the local x / z axes; chamfer c opens where the bridge tubes dock
  const c = 2.6, oct = (r, k = c) => [[-k, -r + k], [k, -r + k], [r - k, -k], [r - k, k], [k, r - k], [-k, r - k], [-r + k, k], [-r + k, -k]];
  b.prism('podGlass', oct(H - 0.55), 10.2, 19.9, { cap: false });
  for (const [y0, y1, r] of [[8.7, 11.3, H], [14.1, 15.2, H - 0.25], [18.1, 21, H]]) b.prism(W, oct(r), y0, y1, { cap: y1 > 20 ? 'roofPale' : 'c:#cfd3d2', floor: 'c:#9da3a4' });
  b.prism('c:#8d9496', oct(H - 3), 7.9, 8.7, { cap: false, floor: true }); b.prism('c:#b9bfc0', oct(7.5, 2.2), 6.3, 7.9, { cap: false, floor: true, topPoly: oct(10, 2.8) });
  // exposed perimeter truss: verticals and V diagonals in front of the glazing bands
  const P = oct(H + 0.12); for (const [a, d] of [[P[1], P[2]], [P[3], P[4]], [P[5], P[6]], [P[7], P[0]]]) { const n = 6, q = t => [a[0] + (d[0] - a[0]) * t, a[1] + (d[1] - a[1]) * t];
    for (let j = 0; j < n; j++) for (const [y0, y1] of [[11.3, 14.1], [15.2, 18.1]]) { const s = q(j / n), e = q((j + 0.5) / n), f = q((j + 1) / n); b.rod(TR, [s[0], y0, s[1]], [e[0], y1, e[1]], 0.13, 6).rod(TR, [e[0], y1, e[1]], [f[0], y0, f[1]], 0.13, 6); }
    for (const y of [11.3, 14.1, 15.2, 18.1]) b.rod(TR, [a[0], y, a[1]], [d[0], y, d[1]], 0.16, 6); }
  // roof plant and stair head from the lidar
  const r = rng(40 + i); for (let j = 0; j < 5; j++) { const a = r() * 6.28, d = 7 + r() * 4; b.box(W, Math.cos(a) * d * 0.8, 21, Math.sin(a) * d * 0.8, 1.2 + r() * 2, 0.6 + r() * 1.3, 1.2 + r() * 1.6, Math.PI / 4); }
  if (!i) for (const s of [0, 1, 2, 3]) b.at(0, 21, 0, s * Math.PI / 2, 1, () => b.box(W, 5.2, 0, 5.2, 9, 2.6, 1.6, Math.PI / 4));
  b.box(W, 0, 21, 0, 6.2, 2.4, 6.2, Math.PI / 4);
  // four caisson columns, 32 m above the lake, and the hanger rods
  const k = 1.95; for (const [sx, sz] of [[k, 0], [-k, 0], [0, k], [0, -k]]) { b.cyl(STEEL, sx, -5, sz, 0.52, 0.52, 36.4, 14); b.cyl('g:#c9cfd0', sx, 31.4, sz, 0.62, 0.62, 0.35, 14); b.cyl('n:#ff3b30', sx, 31.75, sz, 0.1, 0.1, 0.22, 6);
    const dx = Math.sign(sx), dz = Math.sign(sz), e = H - 3.2; for (const y of [30.8, 29.9]) b.rod(STEEL, [sx, y, sz], [dx * e, 21.1, dz * e], 0.055, 5); for (const t of [-1, 1]) b.rod(STEEL, [sx, 30.8, sz], [dx ? dx * 8.4 : t * 8.4, 21.1, dz ? dz * 8.4 : t * 8.4], 0.055, 5); }
  for (const y of [23.6, 26, 28.4]) { const y1 = y + 2.4, C = [[k, 0], [0, k], [-k, 0], [0, -k]]; for (let j = 0; j < 4; j++) { const a = C[j], d = C[(j + 1) % 4]; b.rod(STEEL, [a[0], y, a[1]], [d[0], y1, d[1]], 0.07, 5).rod(STEEL, [a[0], y1, a[1]], [d[0], y1, d[1]], 0.09, 5); } }
});
/** covered footbridge: deck, tubular truss sides, glazed panels, white roof */
function bridge(b, A, B, yA, yB, o = {}) {
  const { w = 3.8, h = 3, roof = true, glass = true, step = 3.6 } = o, dx = B[0] - A[0], dz = B[1] - A[1], L = Math.hypot(dx, dz), n = Math.max(1, Math.round(L / step)), nx = -dz / L * w / 2, nz = dx / L * w / 2;
  const p = (t, s, y) => [A[0] + dx * t + nx * s - O[0], yA + (yB - yA) * t + y, A[1] + dz * t + nz * s - O[1]];
  b.deck('conc', [p(0, 0, 0), p(1, 0, 0)], w, 0.35, W); if (roof) b.deck(W, [p(0, 0, h + 0.18), p(1, 0, h + 0.18)], w + 0.5, 0.2);
  for (const s of [-1, 1]) { b.rod(TR, p(0, s, -0.2), p(1, s, -0.2), 0.14, 6).rod(TR, p(0, s, h), p(1, s, h), 0.14, 6); b.rod(TR, p(0, s * 0.94, 1.1), p(1, s * 0.94, 1.1), 0.04, 5);
    for (let i = 0; i < n; i++) { b.rod(TR, p(i / n, s, 0), p(i / n, s, h), 0.07, 5); b.rod(TR, i % 2 ? p(i / n, s, h) : p(i / n, s, 0), i % 2 ? p((i + 1) / n, s, 0) : p((i + 1) / n, s, h), 0.075, 5); }
    if (glass) { const a = p(0, s * 0.9, 0), c = p(1, s * 0.9, 0), d = p(1, s * 0.9, 1.05), e = p(0, s * 0.9, 1.05); b.quad(W, a, c, d, e).quad(W, c, a, e, d); } }
  for (let i = 1; i < n; i += 2) b.box('n:#fff0d0', ...p(i / n, 0, h - 0.12), 0.5, 0.08, 0.5, 0);
}
function piers(b, A, B, yA, yB, ts) { const a = yawOf(B[0] - A[0], B[1] - A[1]); for (const t of ts) { const x = A[0] + (B[0] - A[0]) * t - O[0], z = A[1] + (B[1] - A[1]) * t - O[1], y = yA + (yB - yA) * t; b.at(x, 0, z, a, 1, () => { for (const s of [-1.3, 1.3]) b.cyl(STEEL, 0, -4, s, 0.34, 0.34, y + 3.7, 12); b.box(STEEL, 0, y - 0.8, 0, 0.7, 0.5, 4.4); b.cyl('conc', 0, -4, 0, 2.3, 2.1, 4.8, 20); }); } }
function cinesphere(b, lod = 11) {
  // double-layer triodetic shell: flat triangular panels inside, tube lattice outside
  const g = new THREE.IcosahedronGeometry(1, lod), P = g.attributes.position, R = CR - 0.42, cut = -CY + 1.2, r = rng(9), key = v => v.map(q => Math.round(q * 1e3)).join(), E = new Map(), N = new Map();
  b.at(CINE[0] - O[0], CY, CINE[1] - O[1], 0.3, 1, () => { for (let i = 0; i < P.count; i += 3) { const v = [0, 1, 2].map(j => [P.getX(i + j), P.getY(i + j), P.getZ(i + j)]); if (Math.max(...v.map(q => q[1])) * CR < cut) continue;
      const s = v.map(q => q.map(c => c * R)), k = r(); b.tri(k > 0.8 ? 'g:#d3d8d9' : k > 0.4 ? 'g:#e2e6e6' : 'g:#eceeed', ...s);
      if (lod > 6) for (let j = 0; j < 3; j++) { const a = v[j], c = v[(j + 1) % 3], ka = key(a), kc = key(c), kk = ka < kc ? ka + kc : kc + ka; if (!E.has(kk)) E.set(kk, [a, c]); N.set(ka, a); } }
    const o = q => q.map(c => c * CR); for (const [a, c] of E.values()) b.rod('g:#c4cacc', o(a), o(c), 0.05, 3); let i = 0; for (const a of N.values()) if (a[1] * CR > cut) { const q = o(a); if (i++ % 2 === 0) b.add('n:#dfeaff', new THREE.TetrahedronGeometry(0.13), new THREE.Matrix4().makeTranslation(...q)); } });
  const x = CINE[0] - O[0], z = CINE[1] - O[1]; b.cyl('conc', x, -4, z, 17.6, 17.2, 5.6, 48); b.cyl('concDark', x, -4, z, 18.4, 18.4, 4.6, 48); if (lod > 6) for (let i = 0; i < 20; i++) { const a = i / 20 * 6.283; b.box('conc', x + Math.cos(a) * 17.3, 0.5, z + Math.sin(a) * 17.3, 1.5, 1.7, 0.6, -a); }
}
const BR = [[[-2508.6, 1473.7], [-2485.3, 1572.6], 8.4, DECK], [[-2466.2, 1649.5], [-2456, 1685], DECK, DECK - 0.2]], up = (p, s) => [p[0] + U[0] * s, p[1] + U[1] * s];
const LINKS = [[[-2506.4, 1597.4], [-2497.6, 1595.2]], [[-2476.4, 1608.2], [-2474.2, 1614.4]], [[-2454.2, 1628], [-2446.4, 1626.1]], [[-2412.8, 1617.6], [-2405.2, 1615.8]]];
const E1 = [[-2369, 1607], [-2324, 1596], DECK, 12.6];   // Pod 5 to the amphitheatre lawn
const HALL = { x: -2453.6, z: 1690.6 };
const podFoot = PODS.map(p => rect(p[0], p[1], 26.6, 26.6, ROT + Math.PI / 4));
const DROP = [[[-2383, 1633], [-2375, 1655], DECK, 1.4], [[-2423.6, 1642], [-2416, 1664], DECK, 1.4], [[-2494, 1637.5], [-2505, 1667], DECK, 1.5]];
export default {
  id: 'ontario-place', name: 'Ontario Place and the Cinesphere', x: O[0], z: O[1], y: 0, near: 1500, far: 16000,
  footprint: [[-2516, 1470], [-2504, 1467], [-2480, 1566], [-2432, 1594], [-2392, 1585], [-2322, 1590], [-2322, 1604], [-2364, 1612], [-2378, 1640], [-2424, 1649], [-2448, 1640], [-2452, 1662], [-2424, 1664], [-2430, 1698], [-2446, 1718], [-2470, 1716], [-2500, 1706], [-2502, 1680], [-2470, 1660], [-2500, 1642], [-2500, 1618], [-2516, 1628], [-2550, 1610], [-2532, 1576], [-2490, 1574]],
  hide: { tree: PODS.map(p => rect(p[0], p[1], 34, 34, ROT + Math.PI / 4)), furniture: PODS.map(p => rect(p[0], p[1], 34, 34, ROT + Math.PI / 4)) },
  info: { built: '1971', architect: 'Eberhard Zeidler', height: 32, text: 'Five steel pods hang by rods from columns sunk in the lake bed, beside the Cinesphere, the first permanent IMAX theatre in the world.' },
  solids: [...podFoot.map(poly => ({ poly, y0: 6.5, y1: DECK - 0.4 })), ...PODS.map(p => ({ poly: rect(p[0], p[1], 5, 5, ROT + Math.PI / 4), y0: -4, y1: 32 })), { poly: ring(...CINE, 17.8, 20), y0: -4, y1: 27 }, ...podFoot.map((poly, i) => ({ poly: rect(...PODS[i], 15, 15, ROT + Math.PI / 4), y0: DECK - 0.4, y1: 21 })), { poly: rect(-2440, 1687, 20, 7, yawOf(20, -5)), y0: 0, y1: 7 }],
  floors: [...podFoot.map(poly => ({ poly, y: DECK })), ...[...BR, E1, ...DROP].map(([a, b, ya, yb]) => ({ poly: corridor([up(a, a === BR[0][0] ? -2 : 0), b], 3.8), yAt: rampY(a, b, ya, yb) })), ...LINKS.map(([a, b]) => ({ poly: corridor([a, b], 4.4), y: DECK })), { poly: rect(HALL.x, HALL.z, 7, 13, ROT), y: DECK - 0.2 }, { poly: rect(-2440, 1687, 26, 7, yawOf(20, -5)), y: 7.1 }],
  async build(lib, ctx) {
    const b = new WB(), k = kit(lib); PODS.forEach((p, i) => pod(b, p[0], p[1], i)); cinesphere(b);
    bridge(b, ...BR[0]); piers(b, BR[0][0], BR[0][1], 8.4, DECK, [0.22, 0.5, 0.78]); bridge(b, ...BR[1]); piers(b, BR[1][0], BR[1][1], DECK, DECK, [0.62]);
    for (const [a, c] of LINKS) bridge(b, a, c, DECK, DECK, { w: 4.4, h: 3.1, step: 2 }); bridge(b, ...E1, { roof: false, glass: false, h: 1.15, w: 2.6 }); piers(b, E1[0], E1[1], DECK, 12.6, [0.35]);
    for (const [a, c, y0, y1] of DROP) { bridge(b, a, c, y0, y1, { roof: false, glass: false, h: 1.15, w: 2.4, step: 2 }); b.cyl(STEEL, (a[0] + c[0]) / 2 - O[0], -3, (a[1] + c[1]) / 2 - O[1], 0.25, 0.25, (y0 + y1) / 2 + 2.7, 10); }
    // hall that joins the bridge, the Cinesphere and the lakefront stairs
    b.at(HALL.x - O[0], 0, HALL.z - O[1], ROT, 1, () => { b.box('podGlass', 0, DECK - 0.4, 0, 6.4, 3.2, 12.6); b.box(W, 0, 13.8, 0, 7.2, 0.7, 13.4); b.box(W, 0, DECK - 1.3, 0, 7.2, 1, 13.4, 0, { bottom: true }); for (const [x, z] of [[-2.8, -5], [2.8, -5], [-2.8, 5], [2.8, 5]]) b.cyl(STEEL, x, -3, z, 0.3, 0.3, 13, 10); });
    b.at(-2462.5 - O[0], 0, 1691.6 - O[1], ROT, 1, () => { b.box('podGlass', 0, DECK - 0.4, 0, 9.5, 3.1, 5); b.box(W, 0, 13.7, 0, 9.5, 0.6, 5.6); b.box(W, 0, DECK - 1.1, 0, 9.5, 0.8, 5.6, 0, { bottom: true }); });
    b.at(-2440 - O[0], 0, 1687 - O[1], yawOf(20, -5), 1, () => { b.box('podGlass', 0, 1.6, 0, 20, 4.6, 6.4); b.box(W, 0, 6.2, 0, 22, 0.9, 7.6); b.box(W, 0, 7.1, 0, 21, 0.5, 6.8); b.box(W, 2, 9.9, 0, 23, 0.35, 5); for (let i = -4; i <= 4; i++) for (const s of [-2.3, 2.3]) b.rod(TR, [2 + i * 2.6, 7, s], [2 + i * 2.6, 9.9, s], 0.07, 6); b.box('conc', 0, -2, 0, 26, 3.6, 10); b.steps('conc', 16.5, 1.4, 0, 5, 9, 0.17, 0.3, -Math.PI / 2); });
    b.text('CINESPHERE', -2438.2 - O[0], 6.65, 1690.9 - O[1], yawOf(20, -5), 0.55, { color: '#23404f' }); b.text('ONTARIO PLACE', -2509.4 - O[0], 11.3, 1472.4 - O[1], ROT + Math.PI, 0.5, { color: '#1c5d8f', bg: '#f4f6f6' });
    nightLights(ctx, [...PODS.map(p => ({ x: p[0], y: 5, z: p[1], color: 0xbfe0ff, intensity: 120, range: 30 })), ...PODS.map(p => ({ x: p[0], y: 25, z: p[1], color: 0xffffff, intensity: 90, range: 26 })), ...[0, 1, 2, 3].map(i => ({ x: CINE[0] + Math.cos(i * 1.57 + 0.7) * 25, y: 3, z: CINE[1] + Math.sin(i * 1.57 + 0.7) * 25, color: 0xd6e4ff, intensity: 220, range: 34 }))]);
    return b.finish(ctx, { ...k, podGlass: lib.facade({ floor: 3.6, bay: 1.5, spandrel: 0, glass: 0x4d6a72, wall: 0xe8ebea, frame: [0.12, 0.08], litRatio: 0.55, base: 0.4 }), roofPale: lib.mat({ pbr: 'roof_gravel', scale: 3, color: 0xcfcfc8 }) });
  },
  buildFar(lib, ctx) {
    const b = new WB(); PODS.forEach(p => b.at(p[0] - O[0], 0, p[1] - O[1], ROT, 1, () => { const s = 26.6; b.box('c:#e6e9e8', 0, 8.7, 0, s, 2.6, s, Math.PI / 4); b.box('g:#39474e', 0, 11.3, 0, s - 0.8, 6.8, s - 0.8, Math.PI / 4); b.box('c:#dfe3e2', 0, 14.1, 0, s, 1.1, s, Math.PI / 4); b.box('c:#e6e9e8', 0, 18.1, 0, s, 2.9, s, Math.PI / 4); for (const [x, z] of [[1.95, 0], [-1.95, 0], [0, 1.95], [0, -1.95]]) b.cyl(STEEL, x, -3, z, 0.52, 0.52, 34.5, 6, { cap: false }); }));
    cinesphere(b, 5); for (const [a, c, ya, yb] of BR) b.deck('c:#e6e9e8', [[a[0] - O[0], ya + 3, a[1] - O[1]], [c[0] - O[0], yb + 3, c[1] - O[1]]], 4, 3.2); return b.finish(ctx, kit(lib));
  },
};
