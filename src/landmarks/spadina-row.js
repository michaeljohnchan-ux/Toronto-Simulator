/* Buildings modelled in Blender (pipeline/blender) along Spadina Avenue, one entry in LOTS per finished front. Every vertex carries the kind of its surface, so the opaque parts of a whole
   group are one draw and the shop windows another. Contact shadows, rain streaks and paint wear were baked in Blender and are laid on from the front; the rooms behind the glass carry their own baked light. */
import { HB, THREE, plain, paint, flatRoof, terrainFor } from './_hoods_lib.js';
/* id: [the end of the front on the right of somebody looking at it, the end on the left, outline of the main block from the right end round to the left end (or the id of the front whose block this one shares, at a corner), colour of its other walls, lower parts behind [[outline, height]], solid things in front [[x0, x1, z0, z1, height]]] */
const LOTS = {
  405: [[-1018.1, -1555.65], [-1019.63, -1560.57], [[-1018.1, -1555.65], [-1004.85, -1559.75], [-1005.13, -1560.65], [-1003.7, -1561.1], [-1004.95, -1565.1], [-1019.63, -1560.57]], 0x8e5a48],
  407: [[-1019.63, -1560.57], [-1021.22, -1565.7], [[-1019.63, -1560.57], [-1001.6, -1566.13], [-1002.75, -1569.88], [-1007.8, -1568.32], [-1008.17, -1569.6], [-1021.22, -1565.7]], 0x9a8c80],
  409: [[-1021.22, -1565.7], [-1022.72, -1570.55], [[-1021.22, -1565.7], [-1006.77, -1570.05], [-1008.3, -1575], [-1022.72, -1570.55]], 0x8c5c4a],
  403: [[-1016.52, -1550.57], [-1018.1, -1555.65], [[-1016.52, -1550.57], [-986.7, -1559.8], [-988.13, -1564.38], [-1004.7, -1559.25], [-1004.85, -1559.75], [-1018.1, -1555.65]], 0x7a7068],
  401: [[-1015, -1545.67], [-1016.52, -1550.57], [[-1015, -1545.67], [-999.92, -1550.35], [-1001.42, -1555.25], [-1016.52, -1550.57]], 0x7a7068],
  421: [[-1030.75, -1592.95], [-1032.83, -1599.9], [[-1030.75, -1592.95], [-1016.4, -1597.12], [-1018.48, -1604.07], [-1032.83, -1599.9]], 0x9fa5a4, [[[[-1016.4, -1597.12], [-992.22, -1604.13], [-994.4, -1611.32], [-1018.48, -1604.07]], 3.8]], [[2.95, 4.15, .4, 1.15, .8], [5.15, 6.35, .4, 1.15, .8]]],
  425: [[-1032.83, -1599.9], [-1035.33, -1608.28], [[-1032.83, -1599.9], [-1017.5, -1604.46], [-1019.95, -1612.86], [-1035.33, -1608.28]], 0x7c5a4c, [[[[-1017.5, -1604.46], [-1002.25, -1609], [-1003.55, -1613.32], [-1005.88, -1612.65], [-1007.08, -1616.67], [-1019.95, -1612.86]], 6.1]], [[5.3, 5.85, .3, .5, 1.5]]],
  '474e': [[-1097.55, -1674.42], [-1092.55, -1658.88], [[-1097.55, -1674.42], [-1117.4, -1668.07], [-1112.42, -1652.53], [-1092.55, -1658.88]], 0xa3a5a2],
  '500s': [[-1105.77, -1702.35], [-1134.63, -1693.6], [[-1105.77, -1702.35], [-1111.27, -1720.4], [-1140.13, -1711.65], [-1134.63, -1693.6]], 0xa39680],
  '500e': [[-1111.27, -1720.4], [-1105.77, -1702.35], '500s', 0xa39680],
  600: [[-1119.25, -1743.63], [-1114.22, -1727.05], null, 0],         // the tower: a whole model, its own walls and roofs; '600f' the same with flat windows, seen from afar
  '600f': [[-1119.25, -1743.63], [-1114.22, -1727.05], null, 0],
  '510s': [[-1034.65, -1713.55], [-1064.85, -1703.97], [[-1034.65, -1713.55], [-1040.17, -1731.45], [-1051.9, -1727.7], [-1056.82, -1742.05], [-1075.33, -1736.22], [-1064.85, -1703.97]], 0x5f4a38],
  '510w': [[-1064.85, -1703.97], [-1075.33, -1736.22], '510s', 0x5f4a38],
  '520n': [[-1055, -1674.1], [-1039.97, -1678.72], [[-1055, -1674.1], [-1044.7, -1640.4], [-1029.6, -1645], [-1030.13, -1647.42], [-1039.97, -1678.72]], 0xa39886],
  '520w': [[-1044.7, -1640.4], [-1055, -1674.1], '520n', 0xa39886],
  530: [[-1039.97, -1678.72], [-1032.02, -1681.22], [[-1039.97, -1678.72], [-1033.67, -1658.7], [-1025.72, -1661.2], [-1032.02, -1681.22]], 0x38383a],
  // College Street, south side towards Huron
  261: [[-1032.03, -1681.22], [-1017.63, -1685.55], [[-1032.03, -1681.22], [-1030.1, -1675.1], [-1028.9, -1675.53], [-1023.77, -1659.07], [-1010.6, -1662.82], [-1012.7, -1669.15], [-1012.97, -1669.05], [-1016.95, -1682.15], [-1016.6, -1682.28], [-1017.63, -1685.55]], 0x4c4e52],
  239: [[-964.47, -1702.45], [-935.52, -1711.1], [[-964.47, -1702.45], [-955.58, -1672.95], [-926.65, -1681.6], [-935.52, -1711.1]], 0xb8a67e, [], [[11.6, 14.9, .3, 1.7, 2.6], [19.2, 22.5, .3, 1.7, 2.6], [27.8, 28.9, .95, 1.15, 1.4]]],
  '239e': [[-935.52, -1711.1], [-926.65, -1681.6], '239', 0xb8a67e],
  243: [[-977.58, -1694.88], [-965.72, -1698.72], [[-977.58, -1694.88], [-964.65, -1655.4], [-952.83, -1659.25], [-961.065, -1684.46], [-965.72, -1698.72]], 0x6a4034],
  '243e': [[-965.72, -1698.72], [-961.065, -1684.46], '243', 0x6a4034],
  // College Street west of Spadina, north side
  280: [[-1148.58, -1689.38], [-1161.35, -1685.53], [[-1148.58, -1689.38], [-1154.88, -1710.05], [-1167.63, -1706.2], [-1161.35, -1685.53]], 0xc4c1b9],
  284: [[-1166.97, -1684.38], [-1181.77, -1679.75], [[-1166.97, -1684.38], [-1176.15, -1713.55], [-1190.97, -1708.92], [-1181.77, -1679.75]], 0x7e6850],
  288: [[-1181.77, -1679.75], [-1192.05, -1676.7], [[-1181.77, -1679.75], [-1193.55, -1717.38], [-1203.8, -1714.15], [-1192.05, -1676.7]], 0x6e4a3e],
  294: [[-1192.05, -1676.7], [-1201.95, -1673.6], [[-1192.05, -1676.7], [-1203.58, -1713.4], [-1213.47, -1710.32], [-1201.95, -1673.6]], 0x3e3e44],
  298: [[-1201.95, -1673.6], [-1207.13, -1672], [[-1201.95, -1673.6], [-1213.47, -1710.32], [-1218.65, -1708.7], [-1207.13, -1672]], 0x9c8a66],
  300: [[-1207.13, -1672], [-1212.1, -1670.45], [[-1207.13, -1672], [-1218.65, -1708.7], [-1223.4, -1706.4], [-1212.1, -1670.45]], 0x34343a],
  '302s': [[-1212.1, -1670.45], [-1216.08, -1669.28], [[-1212.1, -1670.45], [-1220, -1695.57], [-1225.1, -1693.95], [-1217.92, -1669.95], [-1216.08, -1669.28]], 0x7c3a2c],
  '302c': [[-1216.08, -1669.28], [-1217.92, -1669.95], '302s', 0x7c3a2c],
  '302w': [[-1217.92, -1669.95], [-1225.1, -1693.95], '302s', 0x7c3a2c, [], [[14.5, 19.1, 1.4, 3.5, 2.5], [19.8, 21.4, 1.35, 3.15, .9], [22, 23.6, 1.35, 3.15, .9]]],
  '314s': [[-1237.7, -1661.65], [-1243.5, -1659.95], [[-1237.7, -1661.65], [-1236.95, -1664.22], [-1242.17, -1682.07], [-1249.27, -1680], [-1243.5, -1659.95]], 0x7a382c],
  '314c': [[-1236.95, -1664.22], [-1237.7, -1661.65], '314s', 0x7a382c],
  '314e': [[-1242.17, -1682.07], [-1236.95, -1664.22], '314s', 0x7a382c, [], [[5.5, 8.4, .2, .95, 1.1]]],
  312: [[-1243.5, -1659.95], [-1248.85, -1658.4], [[-1243.5, -1659.95], [-1248.63, -1677.75], [-1254.05, -1676.17], [-1248.85, -1658.4]], 0x5a5c5e],
  316: [[-1248.85, -1658.4], [-1270.35, -1652.15], [[-1248.85, -1658.4], [-1251.77, -1668.38], [-1273.25, -1662.1], [-1270.35, -1652.15]], 0x8c7a6c],
  // south side
  289: [[-1184.02, -1645.8], [-1171.17, -1649.45], [[-1184.02, -1645.8], [-1176.2, -1618.6], [-1171.52, -1619.92], [-1170.38, -1615.97], [-1162.25, -1618.3], [-1171.17, -1649.45]], 0xbdb9b0],
  297: [[-1219.22, -1637.13], [-1190.13, -1646.03], null, 0], '297f': [[-1219.22, -1637.13], [-1190.13, -1646.03], null, 0],
  '474n': [[-1117.4, -1668.07], [-1097.55, -1674.42], '474e', 0xa3a5a2],
};
const GROUPS = [{ id: 'spadina-row', name: 'Spadina Avenue', X: -1018.9, Z: -1558.1, ids: [401, 403, 405, 407, 409, 421, 425] }, { id: 'spadina-college', name: 'Spadina and College', X: -1088, Z: -1692, ids: ['474e', '474n', '500s', '500e', '510s', '510w', '520n', '520w', '530', '261'] }, { id: 'college-library', name: 'Lillian H. Smith Library', X: -950, Z: -1695, ids: ['239', '239e', '243', '243e'], range: 140 }, { id: 'college-298', name: 'College Street arcade and hardware shops', X: -1185, Z: -1680, ids: ['280', '284', '288', '294', '298', '300', '302s', '302c', '302w'], range: 130 }, { id: 'college-314', name: 'Bazaar, College Street', X: -1250, Z: -1662, ids: ['312', '314s', '314c', '314e', '316'], range: 120 }, { id: 'college-289', name: 'College Street medical centre', X: -1177, Z: -1645, ids: ['289'], range: 120 },
  { id: 'college-297', name: '297 College Street', X: -1204, Z: -1640, ids: ['297'], farIds: ['297f'], range: 150, tops: [
    [[[-1203.2, -1585.6], [-1200.55, -1578.35], [-1161.97, -1590.53], [-1169.05, -1613.75], [-1181.67, -1618.78], [-1190.13, -1646.03], [-1219.22, -1637.13]], 12.9],
    [[[-1203.05, -1585.15], [-1201.3, -1580.45], [-1171.75, -1589.67], [-1172.67, -1592.6], [-1169.72, -1593.53], [-1171.27, -1598.5], [-1169.65, -1599], [-1174.67, -1615.17], [-1189.7, -1610.5], [-1192.13, -1618.3], [-1182.47, -1621.3], [-1189.75, -1644.78], [-1218.77, -1635.72]], 32.1],
    [[[-1203.58, -1586.85], [-1170.83, -1597.07], [-1171.27, -1598.5], [-1169.65, -1599], [-1174.67, -1615.17], [-1189.7, -1610.5], [-1192.13, -1618.3], [-1187.85, -1619.63], [-1194.63, -1641.28], [-1218.22, -1633.92]], 41.1],
    [[[-1212.05, -1614.1], [-1209.47, -1614.9], [-1204.67, -1599.47], [-1206.38, -1598.95], [-1202.67, -1587.13], [-1184.3, -1592.88], [-1198.4, -1638.1], [-1217.65, -1632.1]], 53.7],
    [[[-1204.8, -1604.3], [-1189.35, -1609.13], [-1196.35, -1631.55], [-1211.8, -1626.75]], 58.2],
    [[[-1201.72, -1595.97], [-1192.17, -1598.95], [-1194.42, -1606.13], [-1203.95, -1603.15]], 56.9]] },
  { id: 'spadina-tower', name: 'Spadina and College tower', X: -1131, Z: -1722, ids: ['600'], farIds: ['600f'], range: 230, tops: [        // City massing: outline, height
    [[[-1167.17, -1706.82], [-1154.63, -1710.57], [-1153.67, -1707.9], [-1112.17, -1720.47], [-1119.97, -1746], [-1173.9, -1730.17]], 8.8],
    [[[-1167.67, -1713.85], [-1144.88, -1720.65], [-1144.13, -1718.13], [-1114.22, -1727.05], [-1119.25, -1743.63], [-1171.88, -1727.9]], 33.1],
    [[[-1160.4, -1716.03], [-1158.38, -1716.63], [-1146.15, -1720.72], [-1145.83, -1720.38], [-1144.88, -1720.65], [-1144.33, -1718.75], [-1143.85, -1718.28], [-1116.55, -1726.42], [-1121.42, -1742.72], [-1164.52, -1729.85]], 45.5],
    [[[-1152.77, -1718.53], [-1146.15, -1720.72], [-1146, -1720.53], [-1144.95, -1720.85], [-1144.33, -1718.75], [-1143.85, -1718.28], [-1116.55, -1726.42], [-1121.42, -1742.72], [-1156.85, -1732.15]], 51.7],
    [[[-1142.4, -1729.15], [-1148.5, -1726.8], [-1147.4, -1721.4], [-1144.38, -1721.78], [-1144.15, -1719.22], [-1121.63, -1725.95], [-1126.08, -1740.8], [-1143.8, -1735.53]], 56.5],
    [[[-1149.55, -1728.57], [-1144.27, -1730.15], [-1145.27, -1733.5], [-1150.55, -1731.92]], 54.7]] }], tmp = {};
const lotsOf = (ids) => { const L = ids.map(id => { const [s, n, poly, back, rear = [], things = []] = LOTS[id], dx = s[0] - n[0], dz = s[1] - n[1], w = Math.hypot(dx, dz), ux = dx / w, uz = dz / w; return { id: String(id), n, s, poly, back, rear, things, w, ux, uz, nx: -uz, nz: ux }; }); for (const l of L) { l.kin = L.filter(q => q === l || q.poly === l.id || q.id === l.poly || (typeof l.poly === 'string' && q.poly === l.poly)); l.block = Array.isArray(l.poly); } return L; };
/* fronts whose roof slopes back from the street: how far, and the height of the eaves; the flat roof behind starts there */
const PENT = { 294: [1.1, 5.8], 298: [1, 5.75], 300: [1, 5.75], 316: [1.1, 7], '302s': [0, 9.4], '302w': [0, 9.4] };
const same = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) < .05;
const at = (l, a, o) => [l.n[0] + l.ux * a + l.nx * o, l.n[1] + l.uz * a + l.nz * o];
const undiff = (a, n) => { for (let k = 0; k < a.length; k += n) for (let i = k + 1; i < k + n; i++) a[i] += a[i - 1]; return a; };
const image = (ctx, name, srgb) => tmp[name] ||= fetch(ctx.url('data/built/' + name + '.webp')).then(r => r.blob()).then(b => createImageBitmap(b, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' })).then(bmp => { const t = new THREE.Texture(bmp); t.flipY = false; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = Math.min(8, ctx.renderer.capabilities.getMaxAnisotropy()); t.needsUpdate = true; t.onUpdate = () => { bmp.close?.(); t.onUpdate = null; }; return t; });

function solidMat(ctx, light, atlas) {
  const painted = ctx.assets.pbr('brick_painted'), red = ctx.assets.pbr('brick_red'), m = new THREE.MeshStandardMaterial({ map: atlas, normalMap: painted.normalMap, normalScale: new THREE.Vector2(.8, .8), roughness: .7, vertexColors: true }); m.name = 'built'; const U = { tLight: { value: light }, tPaint: { value: painted.map }, tRed: { value: red.map }, uNB: ctx.env.uniforms.uNight };
  m.onBeforeCompile = (s) => { Object.assign(s.uniforms, U); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aLight; varying vec3 vL;').replace('#include <uv_vertex>', '#include <uv_vertex>\nvL=aLight;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D tLight,tPaint,tRed; uniform float uNB; varying vec3 vL; float bK; vec3 bL,bRoom;')
      .replace('#include <map_fragment>', `bK=floor(vL.z+.5); bL=texture2D(tLight,vL.xy).rgb; vec4 pic=vec4(1.); vec2 bUv=vMapUv; vec3 pP=texture2D(tPaint,bUv).rgb, pR=texture2D(tRed,bUv).rgb, pA=texture2D(map,bUv).rgb; float aA=texture2D(map,bUv).a;
 if((bK==3.||bK==7.)&&aA<.5)discard; diffuseColor.rgb*= bK==1.?vec3(dot(pP,vec3(.333))*1.8): bK==2.?mix(vec3(dot(pR,vec3(.2126,.7152,.0722))/.128),pR/vec3(.202,.111,.078),.3): (bK==3.||bK==4.||bK==7.)?pA: vec3(1.);`)
      .replace('#include <color_fragment>', `#include <color_fragment>
 bRoom=vec3(0.); if(bK==5.){ bRoom=vColor.rgb*2.5; diffuseColor.rgb=vec3(.02); } else {
  if(bK==1.){ float wear=smoothstep(1.-vColor.a*.62,1.06-vColor.a*.62,bL.b+.12*(pP.r-.5)); diffuseColor.rgb=mix(diffuseColor.rgb,pR*vec3(1.5,1.25,1.15),wear*.85); }
  float ao=bL.r; diffuseColor.rgb*=mix(1.,ao,bK==4.?.35:.6); if(bK<3.) diffuseColor.rgb*=mix(1.,.72+.5*bL.g,.55); }`)
      .replace('#include <normal_fragment_maps>', 'if(bK==1.||bK==2.){\n#include <normal_fragment_maps>\n}')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor= bK==4.?.06: bK==3.?.58: bK==1.?.78: bK==2.?.9: .62;')
      .replace('#include <emissivemap_fragment>', 'if(bK==5.) totalEmissiveRadiance+=bRoom*(.85+.35*uNB); else if(bK==3.) totalEmissiveRadiance+=diffuseColor.rgb*uNB*.8; else if(bK==4.) { vec3 q=diffuseColor.rgb*6.; totalEmissiveRadiance+=q/(1.+.9*q)*vec3(1.,.74,.42)*uNB*step(.58,vColor.a)*1.15; }')
      .replace('#include <aomap_fragment>', '#include <aomap_fragment>\nif(bK==5.){ reflectedLight.indirectDiffuse*=0.; reflectedLight.indirectSpecular*=0.; reflectedLight.directDiffuse*=0.; reflectedLight.directSpecular*=0.; } else { reflectedLight.indirectDiffuse*=mix(.35,1.,bL.r); reflectedLight.indirectSpecular*=mix(.4,1.,bL.r); }'); };
  m.customProgramCacheKey = () => 'built'; return ctx.materials.register(m);
}
function glassMat(ctx) { const m = new THREE.MeshStandardMaterial({ color: 0x9fb0b4, roughness: .05, metalness: 0, transparent: true, opacity: .16, depthWrite: false, envMapIntensity: 1.6 }); m.name = 'builtGlass'; return ctx.materials.register(m, { snow: false }); }
const base = (ctx, L) => { let y = 1e9; for (const l of L.kin) for (const a of [.1, .3, .5, .7, .9]) y = Math.min(y, ctx.heightAt(...at(l, l.w * a, .35))); return y; };

function landmark({ id: gid, name: title, X, Z, ids, farIds, range = 220, tops = [] }) {
const lots = lotsOf(ids), farLots = farIds && lotsOf(farIds), blocks = lots.filter(l => l.block), near = [[X, Z], ...lots.map(l => at(l, l.w / 2, 1))];
async function build(lib, ctx, lots0 = lots) {
  await terrainFor(ctx, near); const [P, atlas, light] = await Promise.all([ctx.loadPack('data/built/built.bin'), image(ctx, 'atlas', true), image(ctx, 'light', false)]), Y = ctx.heightAt(X, Z), g = new THREE.Group(), b = new HB();
  const part = [[], []], sum = [0, 0]; let nv = 0; const vs = [];
  for (const l of lots0) {
    const k = P.meta.b.findIndex(q => q.id === l.id), q = P.meta.b[k]; if (!q) continue; const n = P['m' + k].length, y0 = base(ctx, l) - Y, p = undiff(P['p' + k].slice(), n), u = undiff(P['u' + k].slice(), n), i = undiff(P['i' + k].slice(), P['i' + k].length); vs.push({ l, q, n, y0, p, N: P['n' + k], u, c: P['c' + k], m: P['m' + k], i, off: nv }); nv += n;
    // sides, back and roof of the surveyed block
    if (l.block) { const poly = l.poly.map(a => [a[0] - X, a[1] - Z]); b.col(l.back, 1.5); const F = poly.length; for (let j = 0; j < F; j++) { const a = poly[j], c = poly[(j + 1) % F]; if (l.kin.some(q => same(q.s, l.poly[(j + 1) % F]) && same(q.n, l.poly[j]))) continue; const e0 = PENT[l.id], top = q.h, A = e0?.[0] && !j ? [a[0] - l.nx * e0[0], a[1] - l.nz * e0[0]] : null, C = e0?.[0] && j === F - 2 ? [c[0] - l.nx * e0[0], c[1] - l.nz * e0[0]] : null, hh = y0 + (e0 && !e0[0] ? e0[1] : top); if (A || C) { b.quad('wall', [a[0], y0 - 1.4, a[1]], [c[0], y0 - 1.4, c[1]], [c[0], y0 + e0[1], c[1]], [a[0], y0 + e0[1], a[1]]); const p = A || a, r = C || c; b.quad('wall', [a[0], y0 + e0[1], a[1]], [c[0], y0 + e0[1], c[1]], [r[0], hh, r[1]], [p[0], hh, p[1]]); continue; } b.quad('wall', [a[0], y0 - 1.4, a[1]], [c[0], y0 - 1.4, c[1]], [c[0], hh, c[1]], [a[0], hh, a[1]]); } const pent = PENT[l.id], rf = pent ? poly.map((e, j) => j && j < F - 1 ? e : [e[0] - l.nx * pent[0], e[1] - l.nz * pent[0]]) : poly; b.col(0x8a8680); b.cap('roof', rf, y0 + (pent && !pent[0] ? pent[1] : q.h)); }
    for (const [R, h] of l.rear) { const p2 = R.map(a => [a[0] - X, a[1] - Z]); b.col(l.back, 1.35); b.prism('wall', p2, y0 - 1.4, y0 + h, { cap: false }); b.col(0x8a8680); b.cap('roof', p2, y0 + h); }
    ctx.collision.removeKey('built:' + l.id); if (l.things.length) ctx.collision.addSolids('built:' + l.id, l.things.map(([x0, x1, z0, z1, h]) => ({ poly: [at(l, x0, z0), at(l, x1, z0), at(l, x1, z1), at(l, x0, z1)], y0: y0 + Y - .5, y1: y0 + Y + h })));
  }
  const pos = new Float32Array(nv * 3), nor = new Int8Array(nv * 4), uv = new Float32Array(nv * 2), col = new Uint16Array(nv * 4), al = new Float32Array(nv * 3);
  for (const { l, q, n, y0, p, N, u, c, m, i, off } of vs) {
    for (let v = 0; v < n; v++) { const o = off + v, mm = q.k / 1000, x = p[v] * mm, y = p[n + v] * mm, z = p[2 * n + v] * mm, w = at(l, x, z); pos[o * 3] = w[0] - X; pos[o * 3 + 1] = y + y0; pos[o * 3 + 2] = w[1] - Z; const a = N[v], d = N[2 * n + v]; nor[o * 4] = Math.round(a * l.ux + d * l.nx); nor[o * 4 + 1] = N[n + v]; nor[o * 4 + 2] = Math.round(a * l.uz + d * l.nz);
      const t = m[v] === 3 || m[v] === 4 || m[v] === 7; uv[o * 2] = t ? u[v] / 65535 : u[v] / 2000 - 4; uv[o * 2 + 1] = t ? u[n + v] / 65535 : u[n + v] / 2000 - 4; if (m[v] === 1 || m[v] === 2) { uv[o * 2] /= 2; uv[o * 2 + 1] /= 2; }
      for (let j = 0; j < 3; j++) { const e = c[j * n + v] / 255; col[o * 4 + j] = Math.round(e * e * 65535); } col[o * 4 + 3] = c[3 * n + v] * 257; al[o * 3] = q.light[0] + q.light[1] * Math.min(.998, Math.max(.002, (x + q.m) / (q.w + 2 * q.m))); al[o * 3 + 1] = q.light[3] + q.light[2] * Math.min(.998, Math.max(.002, 1 - (y - q.y0) / q.hy)); al[o * 3 + 2] = m[v]; }
    const s = q.solid; for (const [k, a, e] of [[0, 0, s], [1, s, i.length]]) { const r = new Uint32Array(e - a); for (let j = a; j < e; j++) r[j - a] = i[j] + off; part[k].push(r); sum[k] += r.length; }
  }
  const A = { position: new THREE.BufferAttribute(pos, 3), normal: new THREE.BufferAttribute(nor, 4, true), uv: new THREE.BufferAttribute(uv, 2), color: new THREE.BufferAttribute(col, 4, true), aLight: new THREE.BufferAttribute(al, 3) };
  part.forEach((r, k) => { const G = new THREE.BufferGeometry(), I = new (nv > 65535 ? Uint32Array : Uint16Array)(sum[k]); let o = 0; for (const a of r) { I.set(a, o); o += a.length; } for (const n in A) G.setAttribute(n, A[n]); G.setIndex(new THREE.BufferAttribute(I, 1)); const m = new THREE.Mesh(G, k ? tmp.glassM ||= glassMat(ctx) : tmp.solidM ||= solidMat(ctx, light, atlas)); m.name = k ? 'built-glass' : 'built'; m.castShadow = !k; m.receiveShadow = true; if (k) m.renderOrder = 2; g.add(m); });
  if (lots0.some(l => l.block)) g.add(b.build({ wall: paint(lib), roof: flatRoof(lib) })); return g;
}
/** beyond the near range: the same fronts as pictures baked in Blender on the plain blocks */
async function buildFar(lib, ctx) {
  await terrainFor(ctx, near); const [P, far] = await Promise.all([ctx.loadPack('data/built/built.bin'), image(ctx, 'far', true)]), Y = ctx.heightAt(X, Z), b = new HB();
  for (const l of lots) { const q = P.meta.b.find(e => e.id === l.id); if (!q) continue; const y0 = base(ctx, l) - Y, a = at(l, 0, .1), c = at(l, l.w, .1), v = (y) => q.far[3] + q.far[2] * (1 - (y - q.y0) / q.hy), u0 = q.far[0] + q.far[1] * q.m / (q.w + 2 * q.m), u1 = q.far[0] + q.far[1] * (1 - q.m / (q.w + 2 * q.m)); b.col(0xffffff); b.quad('far', [a[0] - X, y0 - .6, a[1] - Z], [c[0] - X, y0 - .6, c[1] - Z], [c[0] - X, y0 + q.h, c[1] - Z], [a[0] - X, y0 + q.h, a[1] - Z], [[u0, v(-.6)], [u1, v(-.6)], [u1, v(q.h)], [u0, v(q.h)]]); if (!l.block) continue; const poly = l.poly.map(e => [e[0] - X, e[1] - Z]); b.col(l.back); b.prism('plain', poly, y0 - 1.4, y0 + q.h, { cap: false }); b.col(0x8a8680); b.cap('plain', poly, y0 + q.h); }
  const m = tmp.farM ||= ctx.materials.register(new THREE.MeshStandardMaterial({ map: far, roughness: .7, vertexColors: true })); return b.build({ far: m, plain: plain(lib) });
}
return {
  id: gid, name: title, x: X, z: Z, near: range, far: tops.length ? 6000 : 2500,
  hide: { building: blocks.flatMap(l => [l.poly, ...l.rear.map(q => q[0]), ...(l.rear.length ? [[...l.poly.slice(0, 2), ...l.rear[0][0].slice(1, -1), ...l.poly.slice(2)]] : [])]).concat(tops.map(t => t[0])), sign: lots.map(l => [at(l, 0, -1.2), at(l, l.w, -1.2), at(l, l.w, 1.2), at(l, 0, 1.2)]), furniture: lots.filter(l => l.things.length).map(l => [at(l, -.1, 0), at(l, l.w + .1, 0), at(l, l.w + .1, 1.9), at(l, -.1, 1.9)]) },
  solids: blocks.flatMap(l => [{ poly: OPEN[l.id] || l.poly, y0: 20, y1: 39 }, ...l.rear.map(q => ({ poly: q[0], y0: 20, y1: 31.5 }))]).concat(tops.map(([poly, h]) => ({ poly, y0: 20, y1: 30 + h }))), build, buildFar: farLots ? (lib, ctx) => build(lib, ctx, farLots) : buildFar,
}; }
/* the open corner under the 7-Eleven's canopy, seen from its two fronts: one can walk in as far as the doors */
const OPEN = { '510s': [[-1034.65, -1713.55], [-1040.17, -1731.45], [-1051.9, -1727.7], [-1056.82, -1742.05], [-1075.33, -1736.22], [-1065.65, -1706.45], [-1061.74, -1707.69], [-1060.94, -1705.21]] };
export default GROUPS.map(landmark);
