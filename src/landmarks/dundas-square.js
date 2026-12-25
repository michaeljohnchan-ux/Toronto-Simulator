/** Sankofa (Yonge-Dundas) Square and the media walls round it: 10 Dundas East (The Tenor), Atrium on Bay, the Eaton Centre corner tower, 277 Victoria, 33 Dundas East.
 *  All plans and heights from the City of Toronto 3D massing (2026), the 1 m lidar and the 20 surveyed fountain positions in OpenStreetMap. Publishes `screens` (see _yonge_lib.js). */
import * as THREE from 'three';
import { Kit, W, Wp, rect, hash, drape, signAtlas, shopfront, glow, lattice } from './_yonge_lib.js';
const D = { id: 'dundas-square', x: 520, z: -1515 };
const PLAZA = [[924.5, -1307.5], [925.6, -1310.3], [928.3, -1311.8], [933.4, -1312.8], [964.5, -1311.6], [972, -1308.7], [1009.4, -1282.7], [1012.4, -1279.4], [1013.7, -1275.2], [1013.9, -1258.3], [1011.1, -1254.4], [1004.5, -1253.2], [989.8, -1250.3], [930.8, -1250], [927, -1251.3], [924.8, -1255.7]];
const JETS = [[941.2, -1264.1], [945.7, -1264.3], [973.1, -1264.5], [975.8, -1268.7], [977.7, -1264.2], [966.6, -1268.5], [971.1, -1268.8], [968.7, -1264.2], [962.5, -1268.8], [963.8, -1264.1], [959.3, -1264], [958, -1268.8], [953.2, -1268.9], [954.6, -1264.3], [950.2, -1264], [948.4, -1268.7], [943.9, -1268.9], [934.9, -1268.9], [939.7, -1268.8], [936.6, -1264.2]];
const STAGE = [[984.5, -1274], [997.2, -1274], [997.2, -1261], [984.5, -1261]];
// 10 Dundas East
const T1 = [[929, -1393.4], [928.6, -1336.6], [934.4, -1331], [974, -1330.5], [999.2, -1312.7], [1002.3, -1311.4], [1006, -1312.3], [1008.6, -1316.9], [1010.7, -1317], [1011, -1380], [1011.6, -1430], [1006.6, -1434.6], [974, -1435], [973.6, -1417.1], [928.4, -1417.1]];
const T2 = [[928.6, -1393.6], [928.6, -1336.6], [934.4, -1331], [962.7, -1330.6], [962.7, -1328.4], [973.3, -1328.3], [1001.5, -1311.5], [1006.6, -1312.7], [1008.6, -1316.9], [1014.1, -1316.9], [1014.9, -1413.3], [1011.4, -1413.3], [1011.6, -1430], [1007.6, -1434.5], [967, -1436], [967, -1393.5]];
const T3 = [[931.3, -1338.2], [942.8, -1330.8], [983.6, -1330.3], [1002, -1317.5], [1014.1, -1316.9], [1014.9, -1434.5], [967.2, -1436], [967.2, -1393.3], [942, -1393.5], [941.5, -1344.3]];
const T4 = [[931.2, -1338.4], [942.7, -1330.7], [983.6, -1330.3], [1002, -1317.5], [1014.1, -1317], [1014.2, -1327], [1008.3, -1327], [1008.4, -1349.8], [974.8, -1350], [974.8, -1361.3], [965.2, -1361.3], [965, -1346], [941.5, -1346]];
// Atrium on Bay
const A1 = [[905.5, -1387.5], [709.6, -1388.9], [703.4, -1382.8], [703.3, -1376.4], [706.9, -1372.8], [706.7, -1345.2], [713.8, -1338], [724, -1337.9], [728.1, -1333.7], [877, -1332.5], [877.2, -1344.7], [908.1, -1344.6], [908.2, -1359.9], [905.5, -1359.9]];
const A2 = [[905.1, -1390.3], [703.5, -1391.9], [703.1, -1388.4], [700.4, -1388.4], [700, -1343], [707.7, -1342.6], [711.8, -1338.4], [712.1, -1330.8], [877, -1329.6], [877.2, -1344.7], [908.1, -1344.6], [908.4, -1386.4]];
const A3 = [[881.1, -1329.1], [906.1, -1328.9], [908, -1330.3], [908.3, -1344.4], [881.3, -1344.5]];
const AW = [[863, -1385.9], [860.1, -1389.1], [704.9, -1390.3], [702, -1387.5], [701.7, -1342.6], [707.7, -1342.6], [711.8, -1338.4], [711.8, -1332.2], [860, -1331.1], [862.9, -1333.9]];
const V1 = [[1030.7, -1291], [1064.7, -1290.9], [1064.7, -1319.2], [1063, -1319.2], [1063.1, -1367.9], [1031.6, -1368.9], [1032.5, -1319.3], [1030.7, -1319.3]];
const V0 = [[1030.6, -1291], [1032.3, -1287.4], [1039.1, -1282.5], [1064.3, -1282.2], [1064.3, -1291]];
const C1 = [[1030.5, -1223], [1066, -1222.7], [1066.2, -1241.4], [1059.3, -1244.3], [1048.6, -1244.4], [1035.8, -1260.2], [1031.5, -1259.1]];
const C2 = [[1030.5, -1223], [1066, -1222.7], [1066.2, -1241.4], [1059.3, -1244.3], [1037.6, -1244.2], [1032, -1241.5], [1030.8, -1239.2]];
/** scalloped office walls of the Atrium: a shallow V notch every 9.15 m */
function bays(P, step = 9.15, d = 1.05) { const o = [], c = P; for (let i = 0; i < c.length; i++) { const p = c[i], q = c[(i + 1) % c.length], L = Math.hypot(q[0] - p[0], q[1] - p[1]), n = Math.round(L / step), t = [(q[0] - p[0]) / L, (q[1] - p[1]) / L], N = [-t[1], t[0]]; o.push(p); if (L < 14) continue; for (let k = 1; k < n; k++) { const s = L * k / n; for (const [e, h] of [[-1.05, 0], [0, d], [1.05, 0]]) o.push([p[0] + t[0] * (s + e) + N[0] * h * SG, p[1] + t[1] * (s + e) + N[1] * h * SG]); } } return o; }
const SG = 1; const area = P => P.reduce((s, p, i) => { const q = P[(i + 1) % P.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0), cw = P => area(P) > 0 ? P : P.slice().reverse();
const circle = (a, b, r, n = 24, s = 0, e = Math.PI * 2) => Array.from({ length: n }, (_, i) => [a + Math.cos(s + (e - s) * i / n) * r, b + Math.sin(s + (e - s) * i / n) * r]);

function model(lib, ctx, far) {
  const K = new Kit(lib, ctx, D), b = K.b, gy = (a, q) => ctx.heightAt(...W(a, q)), { mat, facade } = lib;
  const M = { granite: mat({ pbr: 'granite_pavers', scale: 2.4, color: 0xb9bcc0, roughness: 0.75 }), dark: mat({ pbr: 'granite_dark', scale: 3 }), black: mat({ color: 0x15171a, roughness: 0.55, metalness: 0.4 }), steel: mat({ color: 0xb9bec3, roughness: 0.38, metalness: 0.75 }), white: mat({ color: 0xe4e6e6, roughness: 0.5, side: THREE.DoubleSide }), panel: mat({ pbr: 'metal_panel', scale: 3, color: 0xc4c9cd, metalness: 0.35 }), stone: mat({ pbr: 'limestone', scale: 3, color: 0xd8cfbf }), roof: mat({ pbr: 'roof_gravel', scale: 3 }), conc: mat({ pbr: 'concrete', scale: 4 }),
    shop: shopfront(ctx, { bay: 5, height: 5.2, transom: 3.3, seed: 3 }), shopHi: shopfront(ctx, { bay: 6, height: 5.4, transom: 4.6, seed: 9, dress: 0, depth: 9 }),
    gTenor: facade({ floor: 4.6, bay: 1.6, glass: 0x4a6472, wall: 0x8d959b, spandrel: 0.2, seed: 4, litRatio: 0.6 }), gAtrium: facade({ floor: 3.75, bay: 1.05, glass: 0x5d6f78, wall: 0xb4b9bb, spandrel: 0.36, frame: [0.1, 0.06], seed: 8, reflect: 1 }), gVic: facade({ floor: 3.9, bay: 1.5, glass: 0x35505f, wall: 0x9c9488, spandrel: 0.4, seed: 5 }), gCity: facade({ floor: 4.2, bay: 1.8, glass: 0x355a6a, wall: 0xd8dcde, spandrel: 0.25, seed: 6, litRatio: 0.7 }),
    tube: glow(ctx, 0xfff2dc, 3.2, 0.7), red: glow(ctx, 0xff2a1a, 3, 0.8), blue: glow(ctx, 0x55b8ff, 2.6, 0.5) };
  const S = signAtlas(ctx, ['10 DUNDAS EAST', 'CINEMAS', 'SANKOFA SQUARE', 'SUBWAY', 'PARKING', 'ATRIUM', 'TICKETS', '277 VICTORIA', 'EATON CENTRE', 'DUNDAS STATION'].map(t => ({ t }))); M.sign = S.mat;

  /* ---- 10 Dundas East ---- */
  K.prism('panel', T1, 12, 23.3, { cap: 'roof' }).prism('panel', T2, 23.3, 34, { cap: 'roof', floor: 'white' }).prism('panel', T3, 34, 54, { cap: 'roof' }).prism('panel', T4, 54, 66.4, { cap: 'roof' });
  K.prism('panel', rect(964, 975, -1361, -1341.5), 66.4, 71.4, { cap: 'roof' }).prism('panel', rect(961.8, 972.2, -1337.8, -1330.5), 66.4, 71.4, { cap: 'roof' }).prism('panel', rect(998, 1008.5, -1324, -1317.4), 66.4, 71.4, { cap: 'roof' });
  K.prism('gTenor', circle(1003.6, -1315.2, 3.3, 20), 34, 38.4, { smooth: true, cap: 'roof' }); b.cyl('steel', 1003.5, 38.4, -1315.4, 0.95, 0.95, 32.6, 16);
  // glazing: Yonge side (W), south and the chamfer to Victoria
  const yg = 17.3; K.wall('gTenor', [931.2, -1393], [931.2, -1345], 38.5, 49.5, 0.0);
  if (!far) {
    for (const [p, q] of [[[928.6, -1393], [928.6, -1336.6]], [[928.6, -1336.6], [934.4, -1331]], [[934.4, -1331], [974, -1330.5]], [[974, -1330.5], [999.2, -1312.7]], [[999.2, -1312.7], [1002.3, -1311.4]], [[1002.3, -1311.4], [1006, -1312.3]], [[1006, -1312.3], [1008.6, -1316.9]], [[1010.8, -1317], [1011, -1380]]]) { const g = Math.min(gy(...p), gy(...q)); K.wall('shop', p, q, g, g + 5.2, 0.12).wall('shopHi', p, q, g + 5.9, 23, 0.12); const c = K.seg(p, q, g + 5.2, g + 5.9, 0.2); b.quad('black', ...c); }
    for (const [a, q] of [[943.3, -1330.4], [953, -1330.3], [962.9, -1330.2], [981.4, -1325], [988.3, -1320.2], [998.2, -1313.3]]) b.cyl('steel', a, 14, q + 1.1, 0.32, 0.32, 9.3, 14);
    // slab edge canopy with downlights
    for (const [p, q] of [[[928.4, -1336.4], [934.4, -1330.6]], [[934.4, -1330.6], [974, -1330.1]], [[974, -1330.1], [999.4, -1312.2]]]) { const L = Math.hypot(q[0] - p[0], q[1] - p[1]); for (let s = 1.5; s < L; s += 3) { const c = K.seg(p, q, 23, 23.1, 1.0, s, s + 0.5); b.quad('tube', [c[0][0], 23.1, c[0][2]], [c[0][0] , 23.1, c[0][2] - 0.4], [c[1][0], 23.1, c[1][2] - 0.4], [c[1][0], 23.1, c[1][2]]); } }
    K.text(S, '10 DUNDAS EAST', 'S', -1330.3, 967, 68.2, 1.9).textSeg(S, 'CINEMAS', [974, -1330.5], [999.2, -1312.7], 21.2, 1.5, 0.3);
    for (let y = 26; y < 65; y += 9.5) for (const [p, q] of [[[942.8, -1330.8], [983.6, -1330.3]], [[983.6, -1330.3], [1002, -1317.5]]]) { const c = K.seg(p, q, y, y + 0.16, 1.1); b.beam('black', c[0], c[1], 0.12, 0.12); }
  }
  const sw = [931.2, -1338.4], s0 = [942.8, -1330.8], s1 = [983.6, -1330.3], s2 = [1002, -1317.5];
  K.screen('tenor-main', K.seg(s0, s1, 48.4, 64.4, 0.9, 1, 25)).screen('tenor-portrait', K.seg(s0, s1, 36.2, 64.4, 0.9, 27, 40)).screen('tenor-chamfer', K.seg(s1, s2, 36.2, 64.4, 0.9, 1.4, 20.9)).screen('tenor-yonge', K.seg(sw, s0, 36.2, 64.4, 0.9, 1, 12.6));
  K.screen('tenor-b1', K.seg(s0, s1, 36.2, 46.8, 0.9, 1, 12.4), 'board').screen('tenor-b2', K.seg(s0, s1, 36.2, 46.8, 0.9, 13.6, 25), 'board');
  K.screen('tenor-p1', K.seg([934.4, -1331], [962.7, -1330.6], 26.3, 33.2, 0.8, 0.8, 13.4), 'board').screen('tenor-p2', K.seg([934.4, -1331], [962.7, -1330.6], 26.3, 33.2, 0.8, 14.6, 27.4)).screen('tenor-p3', K.seg([973.3, -1328.3], [1001.5, -1311.5], 26.3, 33.2, 0.8, 1, 15.5)).screen('tenor-p4', K.seg([973.3, -1328.3], [1001.5, -1311.5], 26.3, 33.2, 0.8, 17, 31.5), 'board');
  K.screen('tenor-ticker-1', K.seg([934.4, -1331], [962.7, -1330.6], 23.7, 25.3, 0.9), 'ticker').screen('tenor-ticker-2', K.seg([973.3, -1328.3], [1001.5, -1311.5], 23.7, 25.3, 0.9), 'ticker');
  K.screen('tenor-w1', K.seg([928.6, -1360], [928.6, -1338], 26, 33.4, 0.6)).screen('tenor-w2', K.seg([928.6, -1386], [928.6, -1363], 26, 33.4, 0.6), 'board');

  /* ---- Atrium on Bay ---- */
  K.prism('stone', A1, 12, 23, { cap: false }).prism('panel', A2, 23, 27.3, { cap: 'roof', floor: 'white' }).prism('panel', A3, 12, 31.4, { cap: 'roof' });
  const wing = cw(AW); K.prism('gAtrium', far ? wing : bays(wing), 27.3, 54.5, { cap: 'roof' });
  for (const [a0, a1, h] of [[701.8, 759.8, 69.4], [814.2, 863.1, 73]]) { const P = cw([[a0 + 3, -1332], [a1 - 3, -1331.4], [a1, -1334.4], [a1, -1386.4], [a1 - 3, -1389.4], [a0 + 3, -1390], [a0, -1387], [a0, -1343]]); K.prism('gAtrium', far ? P : bays(P), 54.5, h, { cap: 'roof' }); }
  K.prism('panel', [[721.4, -1342.9], [739.6, -1342.7], [748.9, -1351.8], [749, -1370.1], [739.9, -1379.3], [721.6, -1379.4], [712.4, -1370.4], [712.3, -1352.1]], 69.4, 73.4, { cap: 'roof' }).prism('panel', rect(840, 852, -1366, -1350), 73, 76.6, { cap: 'roof' });
  K.prism('gAtrium', rect(863, 887.7, -1388.8, -1367.4), 27.3, 51, { cap: 'roof' }).prism('gAtrium', rect(887.7, 906, -1388.6, -1367.3), 27.3, 36.5, { cap: 'roof' });
  if (!far) {
    for (const [dir, pos, lo, hi, q] of [['S', -1328.95, 881.5, 906, 0], ['S', -1332.5, 728.5, 876.8, 0], ['E', 908.3, -1386, -1330.6, 0]]) { const n = Math.ceil((hi - lo) / 30), B = K.b; for (let i = 0; i < n; i++) { const l = lo + (hi - lo) * i / n, h = lo + (hi - lo) * (i + 1) / n, g = dir === 'S' ? Math.min(gy(l, pos + 2), gy(h, pos + 2)) : Math.min(gy(pos + 2, l), gy(pos + 2, h)), pp = pos + 0.12; K.face('shop', dir, pp, l, h, g, g + 5.2).face(pos === -1332.5 ? 'gAtrium' : 'shopHi', dir, pp, l, h, g + 5.6, dir === 'S' && !q && pos > -1330 ? 26 : 22.8); } }
    K.text(S, 'ATRIUM', 'S', -1328.7, 894, 27.6, 2.1).text(S, 'ATRIUM', 'E', 908.6, -1337, 27.6, 2.1).text(S, 'DUNDAS STATION', 'S', -1328.7, 886.5, 21.4, 0.9);
    // rooftop sign tower
    for (const z of [-1351.9, -1357.6]) for (const [a0, a1, h] of [[877, 883, 67], [883, 889, 67], [889, 895, 73.5], [895, 901, 77.5]]) lattice(K, 'steel', [a0, z], [a1, z], 28, h, 6, 0.16);
    for (const [a, h] of [[877, 67], [889, 67], [901, 77.5]]) lattice(K, 'steel', [a, -1357.6], [a, -1351.9], 28, h, 6, 0.14, false);
    const ring = (r, k, t) => { let p; for (let i = 0; i <= 28; i++) { const t0 = -2.0 + 4.0 * i / 28, q = [895 + Math.sin(t0) * r, 67.5 + Math.cos(t0) * r, -1351.3]; if (p) b.beam(k, p, q, t, t, 5); p = q; } }; ring(9.6, 'red', 0.35); ring(8.6, 'tube', 0.2);
  }
  K.screen('atrium-tower', K.corners('S', -1351.2, 878, 900.4, 38, 60)).screen('atrium-tower-e', K.corners('E', 902.2, -1357.8, -1351.7, 38, 76)).screen('atrium-corner-s', K.corners('S', -1328.6, 883, 905, 22.9, 27.2), 'led').screen('atrium-corner-e', K.corners('E', 908.8, -1360, -1346, 15.5 + 7.4, 30.5));

  /* ---- Eaton Centre corner drum and its mast ---- */
  const drum = circle(895.5, -1276.6, 8.9, 36); K.prism('gTenor', drum, 12, 31, { smooth: true, cap: 'roof' }).prism('panel', circle(895.5, -1276.6, 9.3, 36), 22, 22.5, { smooth: true, floor: 'white' }).prism('panel', circle(895.5, -1276.6, 9.2, 36), 30.4, 31.5, { smooth: true, cap: 'roof', floor: 'white' });
  if (!far) {
    const P = [[900.6, -1284.7], [903, -1279.4], [903, -1273.8], [900.5, -1268.4]], B = [[893.5, -1278.6], [893.5, -1274.7]];
    for (let i = 0; i < 3; i++) lattice(K, 'steel', P[i], P[i + 1], 31.5, 68, 4.05, 0.2); lattice(K, 'steel', B[0], B[1], 31.5, 66, 4.05, 0.18); lattice(K, 'steel', B[0], P[0], 31.5, 68, 4.05, 0.16, false); lattice(K, 'steel', B[1], P[3], 31.5, 68, 4.05, 0.16, false); b.beam('steel', [900.6, 68, -1284.7], [900.6, 72, -1284.9], 0.3, 0.3, 6); b.beam('steel', [900.5, 68, -1268.4], [900.5, 72, -1268.2], 0.3, 0.3, 6);
    b.beam('red', [900.6, 72, -1284.9], [903, 68, -1279.4], 0.22, 0.22, 5); b.beam('red', [900.5, 72, -1268.2], [903, 68, -1273.8], 0.22, 0.22, 5); K.text(S, 'EATON CENTRE', 'E', 905, -1276.6, 24, 1.5);
    const g = gy(906, -1278); for (let i = 0; i < 14; i++) { const t0 = -1.35 + i * 0.193, t1 = t0 + 0.193, p = t => [895.5 + Math.cos(t) * 9.0, -1276.6 + Math.sin(t) * 9.0]; K.wall('shop', p(t1), p(t0), g, g + 4.6, 0.03); }
  }
  K.screen('eaton-tower-e', K.corners('E', 904.6, -1285, -1268, 38, 62)).screen('eaton-tower-n', K.seg([904, -1286.4], [890.5, -1286.4], 38, 62)).screen('eaton-tower-s', K.seg([890.5, -1266.8], [904, -1266.8], 38, 62));

  /* ---- 277 Victoria ---- */
  K.prism('gVic', V1, 12, 52.8, { cap: 'roof' }).prism('panel', rect(1030.65, 1064.75, -1319.25, -1290.9), 28, 57.8, { cap: 'roof' }).prism('stone', V0, 12, 28.3, { cap: 'roof' }).prism('panel', rect(1038, 1060, -1313, -1297), 57.8, 61.3, { cap: 'roof' }).box('panel', 1064.7, 1067.2, 21, 57.8, -1309.5, -1304.5);
  K.wall('gVic', [1030.6, -1319], [1030.6, -1291], 29, 57, 0.08).wall('gVic', [1064.8, -1291], [1064.8, -1304.4], 29, 57, 0.08);
  if (!far) { for (const [p, q] of [[[1030.6, -1319], [1030.6, -1291]], [[1030.6, -1291], [1032.3, -1287.4]], [[1032.3, -1287.4], [1039.1, -1282.5]], [[1039.1, -1282.5], [1064.3, -1282.2]]]) { const g = Math.min(gy(...p), gy(...q)); K.wall('shop', p, q, g, g + 5.2, 0.1).wall('shopHi', p, q, g + 5.7, 27, 0.1); } K.text(S, '277 VICTORIA', 'S', -1281.9, 1052, 22.2, 1.1); }
  K.screen('victoria-277', K.corners('S', -1290.2, 1032, 1063, 31, 49)).screen('victoria-277-top', K.corners('S', -1290.2, 1032, 1063, 50.5, 56.8), 'board');

  /* ---- 33 Dundas East: flared drum on the corner ---- */
  K.prism('panel', C1, 23.7, 34.4, { cap: 'roof', floor: 'white' }).prism('gCity', C2, 12, 38.4, { cap: 'roof' }).prism('gCity', rect(1030.5, 1066, -1229.8, -1222.8), 38.4, 43, { cap: 'roof' }).prism('stone', rect(1030.8, 1062.3, -1222.9, -1209.2), 12, 28, { cap: 'roof' });
  b.cyl('gCity', 1036.2, 12, -1257, 4.6, 4.6, 24, 28, { cap: 'roof' }); b.cyl('panel', 1036.2, 34, -1257, 6.3, 6.3, 0.9, 32, { floor: 'white' }); b.cyl('gCity', 1036.4, 34.9, -1257.2, 4.2, 6.3, 32.3, 32, { cap: 'roof' });
  for (let i = 0; i < 3; i++) K.screen('dundas33-drum-' + (i + 1), K.corners('W', 1030.2, -1263.2, -1252, 38.3 + i * 9.4, 47 + i * 9.4)); K.screen('dundas33-n', K.seg([1059, -1244.4], [1042, -1244.4], 26, 36, 0.5)).screen('dundas33-w', K.corners('W', 1030.1, -1243, -1226, 25, 36));
  if (!far) { K.wall('shop', [1030.4, -1240], [1030.4, -1210], 16.2, 21.4, 0.1).wall('shop', [1059, -1244.35], [1038, -1244.25], 15.8, 21, 0.1); }

  if (!far) square(K, M, S, gy);
  for (const [a, y, q, c, i, r] of [[955, 50, -1320, 0xbfd8ff, 420, 62], [975, 42, -1318, 0xffd9e8, 380, 60], [1000, 44, -1303, 0xffe2c0, 420, 62], [928, 44, -1326, 0xcfe0ff, 260, 52], [950, 27, -1322, 0xfff0d8, 130, 34], [988, 27, -1312, 0xfff0d8, 130, 34], [890, 44, -1335, 0xffc8c0, 320, 60], [912, 46, -1276, 0xffd0e0, 360, 58], [897, 46, -1296, 0xd8e8ff, 260, 50], [1048, 38, -1278, 0xd0f0ff, 340, 55], [1020, 50, -1257, 0xffe0f0, 260, 50], [1048, 29, -1255, 0xd8ffe8, 120, 34]]) K.lamp(a, y, q, c, i, r);
  return K.finish(M);
}

/** the granite plane itself, canopy, stage, masts */
function square(K, M, S, gy) {
  const b = K.b, ph = (a, q) => gy(a, q) + 0.05; drape(b, 'granite', PLAZA, 2, ph);
  // dark granite bands across the square and tactile kerb edge
  for (let a = 932; a < 982; a += 7.62) drape(b, 'dark', rect(a, a + 0.45, -1296, -1252), 2, (x, z) => ph(x, z) + 0.012);
  for (let i = 0; i < PLAZA.length; i++) { const p = PLAZA[i], q = PLAZA[(i + 1) % PLAZA.length], L = Math.hypot(q[0] - p[0], q[1] - p[1]), n = Math.ceil(L / 4); for (let k = 0; k < n; k++) { const P = t => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t], u = P(k / n), v = P((k + 1) / n); b.quad('dark', [v[0], ph(...v) - 0.4, v[1]], [u[0], ph(...u) - 0.4, u[1]], [u[0], ph(...u), u[1]], [v[0], ph(...v), v[1]]); b.quad('dark', [u[0], ph(...u) - 0.4, u[1]], [v[0], ph(...v) - 0.4, v[1]], [v[0], ph(...v), v[1]], [u[0], ph(...u), u[1]]); } }
  // fountain gratings with a ring of light
  for (const [a, q] of JETS) { const y = ph(a, q); K.box('steel', a - 0.75, a + 0.75, y - 0.05, y + 0.012, q - 0.75, q + 0.75); K.box('black', a - 0.66, a + 0.66, y - 0.05, y + 0.016, q - 0.66, q + 0.66); for (let i = 0; i < 4; i++) { const s = i & 1 ? 1 : -1, t = i & 2 ? 1 : -1; K.box('blue', a + s * 0.45 - 0.08, a + s * 0.45 + 0.08, y, y + 0.02, q + t * 0.45 - 0.08, q + t * 0.45 + 0.08); } }
  // zig-zag canopy along Dundas
  const line = (P, t) => { let L = 0; const s = P.slice(1).map((q, i) => { const l = Math.hypot(q[0] - P[i][0], q[1] - P[i][1]); L += l; return l; }); let r = t * L; for (let i = 0; i < s.length; i++) { if (r <= s[i] || i === s.length - 1) { const f = r / s[i]; return [P[i][0] + (P[i + 1][0] - P[i][0]) * f, P[i][1] + (P[i + 1][1] - P[i][1]) * f]; } r -= s[i]; } };
  const nP = [[943.5, -1310.3], [950.5, -1309.3], [967.4, -1300.9], [1010.8, -1279.4]], sP = [[940.7, -1301.1], [983.2, -1287.5], [1010.3, -1274.2]], N = 16, yb = 17.6, st = Array.from({ length: N + 1 }, (_, i) => ({ n: line(nP, i / N), s: line(sP, i / N), y: yb + (i % 2 ? 5.5 : 6.7) }));
  for (let i = 0; i < N; i++) { const p = st[i], q = st[i + 1], c = (v, e, d = 0) => [v[0], e.y + d, v[1]]; b.quad('white', c(p.s, p), c(q.s, q), c(q.n, q), c(p.n, p)); b.quad('panel', c(p.s, p, 0.16), c(q.s, q, 0.16), c(q.n, q, 0.16), c(p.n, p, 0.16)); b.quad('black', c(p.s, p, 0), c(q.s, q, 0), c(q.s, q, 0.17), c(p.s, p, 0.17)); b.quad('black', c(q.n, q, 0), c(p.n, p, 0), c(p.n, p, 0.17), c(q.n, q, 0.17));
    b.beam('steel', c(p.s, p, -0.12), c(q.s, q, -0.12), 0.18, 0.18); b.beam('steel', c(p.n, p, -0.12), c(q.n, q, -0.12), 0.18, 0.18);
    const f = 0.12, l = (v, w, t) => [v[0] + (w[0] - v[0]) * t, v[1] + (w[1] - v[1]) * t], a0 = l(p.n, p.s, f), a1 = l(p.n, p.s, 1 - f), k = 0.5, m = [(p.n[0] + q.n[0]) / 2, (p.n[1] + q.n[1]) / 2], m2 = [(p.s[0] + q.s[0]) / 2, (p.s[1] + q.s[1]) / 2], h = (p.y + q.y) / 2 - 0.1, e0 = l(m, m2, f), e1 = l(m, m2, 1 - f); b.beam('tube', [e0[0], h, e0[1]], [e1[0], h, e1[1]], 0.09, 0.09, 6); if (i % 2) for (const [v, w] of [[p.n, p.s], [p.s, p.n]]) { const f0 = l(v, w, 0.14), gr = ph(...f0); b.beam('steel', [f0[0], gr, f0[1]], [f0[0], gr + 3.6, f0[1]], 0.24, 0.24, 10); for (const o of [st[i - 1], st[i + 1]]) if (o) { const t = l(v === p.n ? o.n : o.s, v === p.n ? o.s : o.n, 0.14); b.beam('steel', [f0[0], gr + 3.6, f0[1]], [t[0], o.y - 0.15, t[1]], 0.13, 0.13, 8); } } }
  for (let i = 2; i < N; i += 4) K.lamp((st[i].n[0] + st[i].s[0]) / 2, st[i].y - 0.6, (st[i].n[1] + st[i].s[1]) / 2, 0xffe6c4, 60, 16);
  const cp = [963, -1297.2], cq = [991, -1286.6]; for (let i = 0; i < 3; i++) K.screen('canopy-s' + (i + 1), K.seg(cp, cq, 24.7, 27.3, 0.35, i * 10 + 0.4, i * 10 + 9.6)).screen('canopy-n' + (i + 1), K.seg(cq, cp, 24.7, 27.3, 0.35, i * 10 + 0.4, i * 10 + 9.6)); for (let i = 0; i < 4; i++) { const c = K.seg(cp, cq, 0, 1, 0, i * 9.9, i * 9.9 + 0.1)[0]; b.beam('steel', [c[0], 23, c[2]], [c[0], 27.4, c[2]], 0.2, 0.2); }
  // ticket pavilion and subway entrance beneath its west end
  const pg = 17.35; K.prism('white', rect(950, 967, -1309.1, -1300), pg + 4.6, pg + 5, { floor: true }).box('dark', 950.4, 966.6, pg - 0.6, pg + 0.12, -1308.7, -1300.4).box('panel', 958.4, 966.4, pg, pg + 4.6, -1308.6, -1300.5).face('shop', 'S', -1300.35, 950.4, 966.6, pg + 0.1, pg + 4.6).face('shop', 'N', -1308.75, 950.4, 966.6, pg + 0.1, pg + 4.6).face('shop', 'E', 966.65, -1308.7, -1300.4, pg + 0.1, pg + 4.6);
  K.text(S, 'TICKETS', 'S', -1299.9, 962.5, pg + 3.7, 0.7).text(S, 'SUBWAY', 'W', 949.8, -1304.5, pg + 3.75, 0.75).text(S, 'SUBWAY', 'S', -1299.9, 953.6, pg + 3.7, 0.7); K.box('red', 949.9, 950.1, pg + 3.55, pg + 3.65, -1308.4, -1300.7);
  // stairs down to the station behind the west portal
  for (let i = 0; i < 9; i++) K.box('conc', 950.5 + i * 0.32, 950.82 + i * 0.32, pg - 0.5, pg + 0.1 - i * 0.02, -1307.6, -1301.6); K.face('black', 'W', 950.6, -1307.6, -1301.6, pg + 0.13, pg + 3.4);
  // stage
  const sy = 18.95; K.prism('black', STAGE, 15.5, sy, { cap: 'dark' }); for (let i = 0; i < 5; i++) K.box('dark', 984.5 - 0.35 * (i + 1), 984.5 - 0.35 * i, 17, sy - 0.19 * (i + 1), -1264.5, -1261.5);
  const cy = 26.3, can = [[981.2, -1257], [986.2, -1257.6], [997.6, -1260], [998, -1273.6], [991.4, -1275], [983.6, -1274.6], [979.6, -1268]]; K.prism('white', can, cy, cy + 0.35, { cap: 'panel', floor: true });
  for (let i = 0; i < can.length; i++) { const p = can[i], q = can[(i + 1) % can.length], c = [989, -1266.5]; b.beam('steel', [p[0], cy - 0.1, p[1]], [q[0], cy - 0.1, q[1]], 0.2, 0.2); b.beam('steel', [p[0], cy - 0.1, p[1]], [c[0], cy - 1.3, c[1]], 0.13, 0.13, 6); const m = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]; b.beam('steel', [m[0], cy - 0.1, m[1]], [c[0], cy - 1.3, c[1]], 0.1, 0.1, 6); }
  for (const [a, q] of [[985.2, -1273.4], [996.6, -1273.4], [996.6, -1261.6], [985.2, -1261.6]]) b.beam('steel', [a, sy, q], [a, cy, q], 0.32, 0.32, 12); for (let i = 0; i < 6; i++) { const q = -1272 + i * 2; K.box('black', 984.6, 985, cy - 0.95, cy - 0.45, q - 0.2, q + 0.2); K.face('tube', 'E', 985.02, q - 0.15, q + 0.15, cy - 0.9, cy - 0.5); } b.beam('black', [984.8, cy - 0.35, -1273.2], [984.8, cy - 0.35, -1261.8], 0.12, 0.12);
  K.screen('stage', K.corners('W', 996, -1272.4, -1262.6, sy + 0.7, sy + 6.2)); K.lamp(988, cy - 1.5, -1267, 0xffd6b0, 160, 24);
  // garage portal on the Victoria side + lift kiosk
  K.box('conc', 997.3, 999, 15.4, 19.6, -1268, -1256.4).face('black', 'E', 999.03, -1266.8, -1257.6, 15.6, 18.5).text(S, 'PARKING', 'E', 999.1, -1262.2, 18.7, 0.7).box('conc', 999, 1012, 15.2, 18.3, -1268.6, -1268.2).box('steel', 999, 1012, 18.3, 19.2, -1268.45, -1268.38);
  K.box('panel', 980, 986.2, 17.2, 21.4, -1259.4, -1253).face('shop', 'S', -1252.9, 980, 986.2, 17.55, 21.2).face('shop', 'W', 979.9, -1259.4, -1253, 17.6, 21.2).box('white', 979.4, 986.8, 21.4, 21.65, -1260, -1252.4).text(S, 'PARKING', 'S', -1252.3, 983.1, 20.6, 0.55);
  // light masts
  for (const [a, q] of [[938.2, -1255], [961, -1255.5], [975.8, -1254.4], [1007.7, -1263.4], [932.5, -1299]]) { const g = ph(a, q); b.cyl('steel', a, g, q, 0.17, 0.1, 13, 10); for (const h of [10.6, 12.2]) { b.beam('steel', [a - 1.5, g + h, q], [a + 1.5, g + h, q], 0.08, 0.08); for (let i = -2; i <= 2; i++) { K.box('black', a + i * 0.66 - 0.16, a + i * 0.66 + 0.16, g + h - 0.35, g + h - 0.05, q - 0.2, q + 0.2); K.box('tube', a + i * 0.66 - 0.12, a + i * 0.66 + 0.12, g + h - 0.38, g + h - 0.35, q - 0.15, q + 0.15); } } K.lamp(a, g + 10, q, 0xfff0dc, 190, 32); }
  K.text(S, 'SANKOFA SQUARE', 'W', 941.2, -1305.6, 21.6, 0.85); K.box('black', 941.3, 941.4, 21.5, 22.55, -1309.8, -1301.6);
}

/** animated jets: ballistic streaks, each fountain breathing on its own rhythm */
function fountains(ctx) {
  const per = 110, n = JETS.length * per, base = new THREE.PlaneGeometry(1, 1), g = new THREE.InstancedBufferGeometry(); g.index = base.index; g.attributes.position = base.attributes.position; const P = new Float32Array(n * 4), Q = new Float32Array(n * 4);
  JETS.forEach(([a, q], i) => { const [x, z] = W(a, q), y = ctx.heightAt(x, z) + 0.06; for (let k = 0; k < per; k++) { const j = i * per + k, r = Math.sqrt(hash(j)) * 0.42, t = hash(j + 0.5) * 6.283; P.set([x - D.x + Math.cos(t) * r * 0.6, y, z - D.z + Math.sin(t) * r * 0.6, i], j * 4); Q.set([hash(j + 0.21), hash(j + 0.77), Math.cos(t) * r, Math.sin(t) * r], j * 4); } });
  g.setAttribute('aP', new THREE.InstancedBufferAttribute(P, 4)); g.setAttribute('aQ', new THREE.InstancedBufferAttribute(Q, 4)); g.instanceCount = n; const e = ctx.env.uniforms;
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uTime: e.uTime, uNight: e.uNight, uWind: e.uWind }, vertexShader: `attribute vec4 aP,aQ; uniform float uTime; uniform vec2 uWind; varying vec2 vU; varying float vH,vA,vI;
void main(){ float i=aP.w, sw=.5+.5*sin(uTime*.45+i*.62), pu=.5+.5*sin(uTime*1.3+i*2.1), H=(.7+1.9*sw*sw+.5*pu)*(.72+.45*aQ.y), v=sqrt(19.6*H), T=2.*v/9.8, t=fract(uTime/T*1.0+aQ.x)*T;
 vec3 c=aP.xyz+vec3(aQ.z*t*.42+uWind.x*.02*t*t,max(v*t-4.9*t*t,0.),aQ.w*t*.42+uWind.y*.02*t*t), vel=vec3(aQ.z*.42,v-9.8*t,aQ.w*.42); vec4 mv=modelViewMatrix*vec4(c,1.); vec3 d=mat3(modelViewMatrix)*vel; vec2 dir=normalize(d.xy+vec2(1e-4)); float len=.07+.055*abs(v-9.8*t),w=.028+.03*aQ.y+t*.025; mv.xy+=dir*position.y*len+vec2(-dir.y,dir.x)*position.x*w; vU=position.xy; vH=c.y-aP.y; vI=i; vA=smoothstep(0.,.05,t)*(1.-.5*t/T); gl_Position=projectionMatrix*mv; }`,
    fragmentShader: `uniform float uNight,uTime; varying vec2 vU; varying float vH,vA,vI; void main(){ float a=smoothstep(.5,.05,length(vU*vec2(1.,1.)))*vA; vec3 up=mix(vec3(.45,.75,1.),vec3(1.,.55,.8),.5+.5*sin(uTime*.2+vI*.3)); vec3 c=mix(vec3(.92,.96,1.),up*(1.6*exp(-vH*.55)+.25),uNight); gl_FragColor=vec4(c,a*.62);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 }` }); const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 5; mesh.name = 'fountains'; return mesh;
}
const ready = ctx => Promise.all([0, 1].map(t => ctx.terrain.load(t, -2)));
export default {
  id: 'dundas-square', name: 'Sankofa Square', x: D.x, z: D.z, y: 0, near: 900, far: 9000,
  info: { built: '2002', architect: 'Brown + Storey Architects', height: 9, text: 'The square at Yonge and Dundas, renamed Sankofa Square in 2024: a tilted granite plane with twenty fountains, ringed by the brightest signs in Canada.' },
  hide: { building: [T2, A2, A3, V1, V0, C1, C2, [[1029, -1264], [1042, -1264], [1042, -1250], [1029, -1250]], rect(940, 1011, -1311, -1252)].map(Wp), sign: [T2, A2, A3, V1, V0, C1].map(Wp), tree: [T2, A2, V1, C1, STAGE].map(Wp), ground: [Wp(PLAZA)] },
  solids: [...[[T1, 90], [A2, 90], [A3, 90], [V1, 90], [V0, 90], [C2, 90], [circle(1036.2, -1257, 4.6, 12), 90], [circle(895.5, -1276.6, 9, 14), 90], [rect(950, 967, -1308.8, -1300.3), 22.4], [rect(980, 986.2, -1259.4, -1253), 21.5]].map(([p, y1]) => ({ poly: Wp(p), y0: 10, y1 })), { poly: Wp(STAGE), y0: 15, y1: 18.7 }],
  floors: [{ poly: Wp(STAGE), y: 18.95 }, ...[0, 1, 2, 3, 4].map(i => ({ poly: Wp(rect(984.5 - 0.35 * (i + 1), 984.5 - 0.35 * i, -1264.5, -1261.5)), y: 18.95 - 0.19 * (i + 1) }))],
  async build(lib, ctx) { await ready(ctx); const g = model(lib, ctx, false), f = fountains(ctx); g.add(f); g.userData.jets = f; return g; },
  async buildFar(lib, ctx) { await ready(ctx); return model(lib, ctx, true); },
  update(dt, ctx, o) { const f = o.userData.jets, p = ctx.camera.position; f.visible = ctx.env.season !== 'winter' && Math.hypot(p.x - D.x, p.z - D.z) < 260; },
};
