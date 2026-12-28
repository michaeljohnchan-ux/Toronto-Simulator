/* Buildings modelled in Blender (pipeline/blender) along Spadina Avenue, one entry in LOTS per finished front. Every vertex carries the kind of its surface, so the opaque parts of a whole
   group are one draw and the shop windows another. Contact shadows, rain streaks and paint wear were baked in Blender and are laid on from the front; the rooms behind the glass carry their own baked light. */
import { HB, THREE, plain, flatRoof, terrainFor } from './_hoods_lib.js';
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
  '474n': [[-1117.4, -1668.07], [-1097.55, -1674.42], '474e', 0xa3a5a2],
};
const GROUPS = [{ id: 'spadina-row', name: 'Spadina Avenue', X: -1018.9, Z: -1558.1, ids: [401, 403, 405, 407, 409, 421, 425] }, { id: 'spadina-college', name: 'Spadina and College', X: -1088, Z: -1692, ids: ['474e', '474n', '500s', '500e', '510s', '510w', '520n', '520w', '530'] },
  { id: 'spadina-tower', name: 'Spadina and College tower', X: -1131, Z: -1722, ids: ['600'], farIds: ['600f'], range: 230, tops: [        // City massing: outline, height
    [[[-1167.17, -1706.82], [-1154.63, -1710.57], [-1153.67, -1707.9], [-1112.17, -1720.47], [-1119.97, -1746], [-1173.9, -1730.17]], 8.8],
    [[[-1167.67, -1713.85], [-1144.88, -1720.65], [-1144.13, -1718.13], [-1114.22, -1727.05], [-1119.25, -1743.63], [-1171.88, -1727.9]], 33.1],
    [[[-1160.4, -1716.03], [-1158.38, -1716.63], [-1146.15, -1720.72], [-1145.83, -1720.38], [-1144.88, -1720.65], [-1144.33, -1718.75], [-1143.85, -1718.28], [-1116.55, -1726.42], [-1121.42, -1742.72], [-1164.52, -1729.85]], 45.5],
    [[[-1152.77, -1718.53], [-1146.15, -1720.72], [-1146, -1720.53], [-1144.95, -1720.85], [-1144.33, -1718.75], [-1143.85, -1718.28], [-1116.55, -1726.42], [-1121.42, -1742.72], [-1156.85, -1732.15]], 51.7],
    [[[-1142.4, -1729.15], [-1148.5, -1726.8], [-1147.4, -1721.4], [-1144.38, -1721.78], [-1144.15, -1719.22], [-1121.63, -1725.95], [-1126.08, -1740.8], [-1143.8, -1735.53]], 56.5],
    [[[-1149.55, -1728.57], [-1144.27, -1730.15], [-1145.27, -1733.5], [-1150.55, -1731.92]], 54.7]] }], tmp = {};
const lotsOf = (ids) => { const L = ids.map(id => { const [s, n, poly, back, rear = [], things = []] = LOTS[id], dx = s[0] - n[0], dz = s[1] - n[1], w = Math.hypot(dx, dz), ux = dx / w, uz = dz / w; return { id: String(id), n, s, poly, back, rear, things, w, ux, uz, nx: -uz, nz: ux }; }); for (const l of L) { l.kin = L.filter(q => q === l || q.poly === l.id || q.id === l.poly || (typeof l.poly === 'string' && q.poly === l.poly)); l.block = Array.isArray(l.poly); } return L; };
const same = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) < .05;
const at = (l, a, o) => [l.n[0] + l.ux * a + l.nx * o, l.n[1] + l.uz * a + l.nz * o];
const undiff = (a, n) => { for (let k = 0; k < a.length; k += n) for (let i = k + 1; i < k + n; i++) a[i] += a[i - 1]; return a; };
const image = (ctx, name, srgb) => tmp[name] ||= fetch(ctx.url('data/built/' + name + '.webp')).then(r => r.blob()).then(b => createImageBitmap(b, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' })).then(bmp => { const t = new THREE.Texture(bmp); t.flipY = false; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = Math.min(8, ctx.renderer.capabilities.getMaxAnisotropy()); t.needsUpdate = true; t.onUpdate = () => { bmp.close?.(); t.onUpdate = null; }; return t; });

function solidMat(ctx, light, atlas) {
  const painted = ctx.assets.pbr('brick_painted'), red = ctx.assets.pbr('brick_red'), m = new THREE.MeshStandardMaterial({ map: atlas, normalMap: painted.normalMap, normalScale: new THREE.Vector2(.8, .8), roughness: .7, vertexColors: true }); m.name = 'built'; const U = { tLight: { value: light }, tPaint: { value: painted.map }, tRed: { value: red.map }, uNB: ctx.env.uniforms.uNight };
  m.onBeforeCompile = (s) => { Object.assign(s.uniforms, U); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aLight; varying vec3 vL;').replace('#include <uv_vertex>', '#include <uv_vertex>\nvL=aLight;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D tLight,tPaint,tRed; uniform float uNB; varying vec3 vL; float bK; vec3 bL,bRoom;')
      .replace('#include <map_fragment>', `bK=floor(vL.z+.5); bL=texture2D(tLight,vL.xy).rgb; vec4 pic=vec4(1.); vec2 bUv=vMapUv; vec3 pP=texture2D(tPaint,bUv).rgb, pR=texture2D(tRed,bUv).rgb, pA=texture2D(map,bUv).rgb; float aA=texture2D(map,bUv).a;
 if(bK==3.&&aA<.5)discard; diffuseColor.rgb*= bK==1.?vec3(dot(pP,vec3(.333))*1.8): bK==2.?mix(vec3(dot(pR,vec3(.2126,.7152,.0722))/.128),pR/vec3(.202,.111,.078),.3): (bK==3.||bK==4.)?pA: vec3(1.);`)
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

function landmark({ id: gid, name: title, X, Z, ids, farIds, range = 160, tops = [] }) {
const lots = lotsOf(ids), farLots = farIds && lotsOf(farIds), blocks = lots.filter(l => l.block), near = [[X, Z], ...lots.map(l => at(l, l.w / 2, 1))];
async function build(lib, ctx, lots0 = lots) {
  await terrainFor(ctx, near); const [P, atlas, light] = await Promise.all([ctx.loadPack('data/built/built.bin'), image(ctx, 'atlas', true), image(ctx, 'light', false)]), Y = ctx.heightAt(X, Z), g = new THREE.Group(), b = new HB();
  const part = [[], []], sum = [0, 0]; let nv = 0; const vs = [];
  for (const l of lots0) {
    const k = P.meta.b.findIndex(q => q.id === l.id), q = P.meta.b[k]; if (!q) continue; const n = P['m' + k].length, y0 = base(ctx, l) - Y, p = undiff(P['p' + k].slice(), n), u = undiff(P['u' + k].slice(), n), i = undiff(P['i' + k].slice(), P['i' + k].length); vs.push({ l, q, n, y0, p, N: P['n' + k], u, c: P['c' + k], m: P['m' + k], i, off: nv }); nv += n;
    // sides, back and roof of the surveyed block
    if (l.block) { const poly = l.poly.map(a => [a[0] - X, a[1] - Z]); b.col(l.back); const F = poly.length; for (let j = 0; j < F; j++) { const a = poly[j], c = poly[(j + 1) % F]; if (l.kin.some(q => same(q.s, l.poly[(j + 1) % F]) && same(q.n, l.poly[j]))) continue; b.quad('plain', [a[0], y0 - 1.4, a[1]], [c[0], y0 - 1.4, c[1]], [c[0], y0 + q.h, c[1]], [a[0], y0 + q.h, a[1]]); } b.col(0x8a8680); b.cap('roof', poly, y0 + q.h); }
    for (const [R, h] of l.rear) { const p2 = R.map(a => [a[0] - X, a[1] - Z]); b.col(l.back, .9); b.prism('plain', p2, y0 - 1.4, y0 + h, { cap: false }); b.col(0x8a8680); b.cap('roof', p2, y0 + h); }
    ctx.collision.removeKey('built:' + l.id); if (l.things.length) ctx.collision.addSolids('built:' + l.id, l.things.map(([x0, x1, z0, z1, h]) => ({ poly: [at(l, x0, z0), at(l, x1, z0), at(l, x1, z1), at(l, x0, z1)], y0: y0 + Y - .5, y1: y0 + Y + h })));
  }
  const pos = new Float32Array(nv * 3), nor = new Int8Array(nv * 4), uv = new Float32Array(nv * 2), col = new Uint16Array(nv * 4), al = new Float32Array(nv * 3);
  for (const { l, q, n, y0, p, N, u, c, m, i, off } of vs) {
    for (let v = 0; v < n; v++) { const o = off + v, mm = q.k / 1000, x = p[v] * mm, y = p[n + v] * mm, z = p[2 * n + v] * mm, w = at(l, x, z); pos[o * 3] = w[0] - X; pos[o * 3 + 1] = y + y0; pos[o * 3 + 2] = w[1] - Z; const a = N[v], d = N[2 * n + v]; nor[o * 4] = Math.round(a * l.ux + d * l.nx); nor[o * 4 + 1] = N[n + v]; nor[o * 4 + 2] = Math.round(a * l.uz + d * l.nz);
      const t = m[v] === 3 || m[v] === 4; uv[o * 2] = t ? u[v] / 65535 : u[v] / 2000 - 4; uv[o * 2 + 1] = t ? u[n + v] / 65535 : u[n + v] / 2000 - 4; if (m[v] === 1 || m[v] === 2) { uv[o * 2] /= 2; uv[o * 2 + 1] /= 2; }
      for (let j = 0; j < 3; j++) { const e = c[j * n + v] / 255; col[o * 4 + j] = Math.round(e * e * 65535); } col[o * 4 + 3] = c[3 * n + v] * 257; al[o * 3] = q.light[0] + q.light[1] * Math.min(.998, Math.max(.002, (x + q.m) / (q.w + 2 * q.m))); al[o * 3 + 1] = q.light[3] + q.light[2] * Math.min(.998, Math.max(.002, 1 - (y - q.y0) / q.hy)); al[o * 3 + 2] = m[v]; }
    const s = q.solid; for (const [k, a, e] of [[0, 0, s], [1, s, i.length]]) { const r = new Uint32Array(e - a); for (let j = a; j < e; j++) r[j - a] = i[j] + off; part[k].push(r); sum[k] += r.length; }
  }
  const A = { position: new THREE.BufferAttribute(pos, 3), normal: new THREE.BufferAttribute(nor, 4, true), uv: new THREE.BufferAttribute(uv, 2), color: new THREE.BufferAttribute(col, 4, true), aLight: new THREE.BufferAttribute(al, 3) };
  part.forEach((r, k) => { const G = new THREE.BufferGeometry(), I = new (nv > 65535 ? Uint32Array : Uint16Array)(sum[k]); let o = 0; for (const a of r) { I.set(a, o); o += a.length; } for (const n in A) G.setAttribute(n, A[n]); G.setIndex(new THREE.BufferAttribute(I, 1)); const m = new THREE.Mesh(G, k ? tmp.glassM ||= glassMat(ctx) : tmp.solidM ||= solidMat(ctx, light, atlas)); m.name = k ? 'built-glass' : 'built'; m.castShadow = !k; m.receiveShadow = true; if (k) m.renderOrder = 2; g.add(m); });
  if (lots0.some(l => l.block)) g.add(b.build({ plain: plain(lib), roof: flatRoof(lib) })); return g;
}
/** beyond 160 m: the same fronts as pictures baked in Blender on the plain blocks */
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
