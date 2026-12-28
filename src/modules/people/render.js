// Two BatchedMeshes (solid and alpha-tested hair) share one instance table; bones come from a baked clip texture.
import * as THREE from 'three';
// fx: instance table x0.w = identity + 64 * (63 * opacity + 64 * 10 * metres drawn nearer than it is). Opacity is dithered; the depth offset lets somebody step through a painted-on shop door
export const FXV = 'flat varying float vFade; float vBias = 0.; float pFx(float w) { float k = floor(w / 64.), b = floor(k / 64.); vFade = (k - b * 64.) / 63.; vBias = b * .1; return w - k * 64.; }';
export const FXF = 'flat varying float vFade; uniform float uDith; void pFade() { if (vFade < .99 && fract(uDith + 52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) >= vFade) discard; }';
export const BIAS = 'if (vBias > .05) { float zb = min(mvPosition.z + vBias, -.3); gl_Position.z = (projectionMatrix[2][2] * zb + projectionMatrix[3][2]) / -zb * gl_Position.w; }';
const VP = `${FXV}
attribute vec2 pUv; attribute vec4 pAux, pBi, pBw; uniform sampler2D uBones, uInst; uniform vec2 uBoneSize; varying vec2 vPUv; varying float vAo; varying vec3 vPTint; varying vec2 vRest; flat varying ivec2 vPS;
mat4 pBone(float x, vec4 a) { mat4 M = mat4(0.); float iw = 1. / uBoneSize.x;
  for (int i = 0; i < 4; i++) { float w = pBw[i]; if (w <= 0.) continue; float u = (a.w * 78. + pBi[i] * 3. + .5) * iw; for (int k = 0; k < 3; k++) { vec2 t = vec2(u + float(k) * iw, a.x); vec4 r = textureLod(uBones, t, 0.); if (a.z > 0.) r = mix(r, textureLod(uBones, vec2(t.x, a.y), 0.), a.z); M[k] += r * w; } }
  M[3] = vec4(0., 0., 0., 1.); return M; }`;
const VB = `#include <batching_vertex>
  int pid = int(getIndirectIndex(gl_DrawID)); vec4 pA = texelFetch(uInst, ivec2(0, pid), 0); pA.w = pFx(pA.w); mat4 pM = pBone(0., pA); int pSl = int(pAux.y + .5);
  vPUv = pUv; vAo = pAux.z / 255.; vPS = ivec2(int(pAux.x + .5), pSl); vRest = position.xy; vPTint = pSl >= 1 && pSl <= 5 ? texelFetch(uInst, ivec2(pSl, pid), 0).rgb : pSl == 12 || pSl == 13 ? texelFetch(uInst, ivec2(1, pid), 0).rgb : pSl == 14 || pSl == 15 ? texelFetch(uInst, ivec2(2, pid), 0).rgb : pSl == 6 ? vec3(texelFetch(uInst, ivec2(1, pid), 0).a) : vec3(1.);`;
const FP = `${FXF}
uniform mediump sampler2DArray uSkin, uCloth, uWeave, uHair; varying vec2 vPUv; varying float vAo; varying vec3 vPTint; varying vec2 vRest; flat varying ivec2 vPS;`;
export function makeMaterials(ctx, tex, bones) {
  const uni = { uDith: { value: 0 }, uBones: { value: bones.tex }, uBoneSize: { value: new THREE.Vector2(bones.W, bones.H) }, uInst: { value: null }, uSkin: { value: tex.skin }, uCloth: { value: tex.cloth }, uWeave: { value: tex.weave }, uHair: { value: tex.hair } };
  const vert = (s) => { Object.assign(s.uniforms, uni); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + VP).replace('#include <batching_vertex>', VB).replace('#include <beginnormal_vertex>', 'vec3 objectNormal = normal * mat3(pM);').replace('#include <begin_vertex>', 'vec3 transformed = (vec4(position, 1.) * pM).xyz;').replace('#include <project_vertex>', '#include <project_vertex>\n' + BIAS); };
  const solid = new THREE.MeshStandardMaterial({ roughness: .8, metalness: 0, side: THREE.DoubleSide }), hair = new THREE.MeshStandardMaterial({ roughness: .55, metalness: 0, side: THREE.DoubleSide, alphaTest: .42 });
  solid.onBeforeCompile = (s) => { vert(s); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + FP)
    .replace('#include <map_fragment>', `pFade(); float pRough = .82; vec2 pdx = dFdx(vPUv), pdy = dFdy(vPUv); { int S = vPS.y; vec3 L = vec3(vPUv, float(vPS.x));
      if (S == 6 || S == 7) { diffuseColor.rgb = textureGrad(uSkin, L, pdx, pdy).rgb * vPTint; pRough = S == 7 ? .07 : .5; } else if (S == 8) { diffuseColor.rgb = vec3(.018); pRough = .35; } else if (S == 11) { diffuseColor.rgb = vec3(.02, .03, .05); pRough = .08; } else if (S == 9) { diffuseColor.rgb = vec3(.78, .76, .72); pRough = .7; }
      else if (S >= 12) { float y = vRest.y, k = S == 12 ? abs(fract(y * 10.5) - .5) * 2. : 0.; diffuseColor.rgb = vPTint * (S == 12 ? 1. - .45 * smoothstep(.8, 1., k) : S == 13 ? 1. - .4 * smoothstep(.9, 1., 1. - abs(vRest.x) * 45.) : .8 + .2 * sin(S == 15 ? (y + vRest.x * .55 * sign(vRest.x)) * 330. : vRest.x * 900.)); pRough = S == 12 ? .5 : .9; }
      else { vec4 t = textureGrad(uCloth, L, pdx, pdy); diffuseColor.rgb = S == 0 ? t.rgb : min(t.rgb * vPTint * 2., vec3(.92)); } }`)
    .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = pRough;')
    .replace('#include <normal_fragment_maps>', `if (vPS.y < 5) { vec3 n = textureGrad(uWeave, vec3(vPUv, float(vPS.x)), pdx, pdy).xyz * 2. - 1.; vec3 q0 = dFdx(-vViewPosition), q1 = dFdy(-vViewPosition), q1p = cross(q1, normal), q0p = cross(normal, q0), T = q1p * pdx.x + q0p * pdy.x, Bt = q1p * pdx.y + q0p * pdy.y; float d = max(dot(T, T), dot(Bt, Bt)); if (d > 0.) normal = normalize(normal + (T * n.x + Bt * n.y) * inversesqrt(d) * .7); }
      if (vPS.y == 12) { float a = fract(vRest.y * 10.5) - .5; normal = normalize(normal + (viewMatrix * vec4(0., 1., 0., 0.)).xyz * a * abs(a) * 2.6); }`)
    .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      if (vPS.y == 6) { vec3 sss = vec3(1.06, .97, .93); reflectedLight.indirectDiffuse *= sss; reflectedLight.directDiffuse += diffuseColor.rgb * vec3(.05, .018, .01) * reflectedLight.indirectDiffuse; }`)
    .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= vAo; reflectedLight.indirectSpecular *= vAo * vAo; reflectedLight.directSpecular *= mix(.35, 1., vAo);'); };
  const ALPHA = 'vec4 pH = texture(uHair, vec3(vPUv, float(vPS.x)));  { vec2 q = max(abs(dFdx(vPUv)), abs(dFdy(vPUv))) * 1024.; pH.a = min(1., pH.a * (1. + max(0., log2(max(q.x, q.y))) * .35)); }';
  hair.onBeforeCompile = (s) => { vert(s); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + FP).replace('#include <map_fragment>', 'pFade(); ' + ALPHA + ' diffuseColor = vPS.y == 10 ? vec4(vec3(.012), pH.a) : vec4(min(pH.rgb * vPTint * 2., vec3(.9)), pH.a);')
    .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = .5;').replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= vAo; reflectedLight.indirectSpecular *= vAo * vAo; reflectedLight.directSpecular *= vAo * .6;'); };
  solid.customProgramCacheKey = () => 'people-solid'; hair.customProgramCacheKey = () => 'people-hair';
  const depth = (h) => { const d = new THREE.MeshDepthMaterial({ depthPacking: THREE.BasicDepthPacking, side: THREE.DoubleSide }); d.onBeforeCompile = (s) => { vert(s); if (h) s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + FP).replace('#include <map_fragment>', ALPHA + ' if (pH.a < .42) discard;'); }; d.customProgramCacheKey = () => 'people-depth' + h; return d; };
  ctx.materials.register(solid, { snow: false, wet: false }); ctx.materials.register(hair, { snow: false, wet: false });
  return { solid, hair, dSolid: depth(0), dHair: depth(1), uni };
}
/** GPU texture array from numbered webp files */
export async function textureArray(ctx, base, n, w, h, srgb, scale = 1) {
  const url = (k) => ctx.url(`models/people/${base}${k}.webp`), W = w * scale, H = h * scale, t = new THREE.DataArrayTexture(null, W, H, n); t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.flipY = false; t.needsUpdate = true;
  const maps = await Promise.all(Array.from({ length: n }, async (_, k) => createImageBitmap(await (await fetch(url(k))).blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none', resizeWidth: W, resizeHeight: H, resizeQuality: 'high' })));
  t.source.dataReady = false; ctx.renderer.initTexture(t); maps.forEach((im, k) => { const s = new THREE.Texture(im); s.flipY = false; s.generateMipmaps = false; s.colorSpace = t.colorSpace; s.minFilter = THREE.LinearFilter; t.generateMipmaps = k === n - 1; ctx.renderer.copyTextureToTexture(s, t, null, new THREE.Vector3(0, 0, k)); s.dispose(); im.close(); });
  t.generateMipmaps = true; return t;
}
/** A float table of one row per person on the graphics card. Only the rows somebody wrote to are sent again (all of them while a crowd is about): most of the time that is the player's own body and nobody else. */
class Rows {
  constructor(tex, n) { this.tex = tex; this.n = n; this.set = new Set(); this.all = true; tex.onUpdate = () => { this.set.clear(); this.all = false; }; tex.needsUpdate = true; }
  mark(i) { if (this.all || this.set.has(i)) return; const t = this.tex; this.set.add(i); if (this.set.size > 24) { this.all = true; t.clearUpdateRanges(); } else t.addUpdateRange(i * this.n, this.n); t.needsUpdate = true; }
}
export class Crowd {
  constructor(ctx, mats, geos, cap) {           // geos: [[solidGeo, hairGeo|null], ...] one per look
    this.ctx = ctx; this.cap = cap; this.inst = new Float32Array(cap * 6 * 4); this.instTex = new THREE.DataTexture(this.inst, 6, cap, THREE.RGBAFormat, THREE.FloatType); this.instTex.needsUpdate = true; mats.uni.uInst.value = this.instTex;
    this.meshes = [0, 1].map(h => { const G = geos.map(g => g[h]), nv = G.reduce((a, g) => a + (g ? g.attributes.position.count : 0), 0), ni = G.reduce((a, g) => a + (g ? g.index.count : 0), 0);
      const b = new THREE.BatchedMesh(cap, nv, ni, h ? mats.hair : mats.solid); b.sortObjects = false; b.frustumCulled = false; b.castShadow = !h; b.receiveShadow = true; b.customDepthMaterial = h ? mats.dHair : mats.dSolid; b.name = h ? 'people-hair' : 'people';
      b.lod = G.map(g => { if (!g) return null; const id = b.addGeometry(g), I = b._geometryInfo[id]; I.boundingBox = new THREE.Box3(new THREE.Vector3(-.75, -.1, -.75), new THREE.Vector3(.75, 2.3, .75)); I.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), 1.35); return g.userData.lods.map(([s, c]) => { b._geometryInfo.push({ ...I, start: I.start + s, count: c, reservedIndexCount: 0, reservedVertexCount: 0 }); b._geometryCount++; return b._geometryInfo.length - 1; }); });
      const first = b.lod.find(Boolean)[0]; for (let i = 0; i < cap; i++) { b.addInstance(first); b.setVisibleAt(i, false); } b.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6); ctx.scene.add(b); return b; });
    this.look = new Int16Array(cap).fill(-1); this.id = new Uint8Array(cap); this.dim = new Uint8Array(cap); this.shadowCams = new Map(); const S = this.meshes[0]; S.onBeforeShadow = (r, o, cam, shadowCam) => this.shadow(S, shadowCam);
    this.meshes[1]._matricesTexture.dispose(); this.meshes[1]._matricesTexture = this.meshes[0]._matricesTexture; this.M = this.meshes[0]._matricesTexture.image.data; this.rowsM = new Rows(this.meshes[0]._matricesTexture, 16); this.rowsI = new Rows(this.instTex, 24); geos.forEach(g => g.forEach(x => x?.dispose()));
  }
  /** shadow draw list: the two finest cascades only, people within 40 m of the viewer, coarsest level (one finer within 8 m) */
  shadow(b, cam) {
    const W = this.shadowCams, f = this.ctx.engine.frame; W.set(cam, [cam.right, f]); let rank = 0; for (const [k, w] of W) if (f - w[1] > 30) W.delete(k); else if (k !== cam && w[0] < cam.right) rank++;
    b._multiDrawCount = 0; if (rank > 1) return;
    const M = this.M, C = this.ctx.camera.position, ix = b._indirectTexture.image.data, e = cam.matrixWorldInverse.elements, R = cam.right + 1.4, T = cam.top + 1.4; let n = 0;
    for (let i = 0; i < this.cap; i++) { const k = this.look[i]; if (k < 0 || this.dim[i]) continue; const x = M[i * 16 + 12], y = M[i * 16 + 13] + 1, z = M[i * 16 + 14], d = (x - C.x) ** 2 + (y - C.y) ** 2 + (z - C.z) ** 2; if (d > 1600 || Math.abs(e[0] * x + e[4] * y + e[8] * z + e[12]) > R || Math.abs(e[1] * x + e[5] * y + e[9] * z + e[13]) > T) continue;
      const g = b._geometryInfo[b.lod[k][d < 64 ? 3 : 4]]; b._multiDrawStarts[n] = g.start * 4; b._multiDrawCounts[n] = g.count; ix[n++] = i; }
    b._multiDrawCount = n; b._indirectTexture.needsUpdate = true;
  }
  show(i, look, lod) { this.look[i] = lod < 0 ? -1 : look; for (const b of this.meshes) { const g = b.lod[look]; if (lod < 0 || !g) { b.setVisibleAt(i, false); continue; } b.setGeometryIdAt(i, g[lod]); b.setVisibleAt(i, true); } }
  static(i, id, skin, cols) { this.rowsI.mark(i); const o = i * 24; this.id[i] = id; this.inst[o + 3] = id + 64 * 63; this.inst[o + 7] = skin; for (let k = 0; k < 5; k++) { const c = cols[k] || cols[0]; this.inst[o + 4 + k * 4] = c[0]; this.inst[o + 5 + k * 4] = c[1]; this.inst[o + 6 + k * 4] = c[2]; } }
  /** sl: slope of the ground the way they face; the figure is sheared by it, so both feet touch */
  pose(i, x, y, z, h, s, va, vb, w, sl = 0) { this.rowsM.mark(i); this.rowsI.mark(i); const c = Math.cos(h) * s, n = Math.sin(h) * s, M = this.M, o = i * 16, q = i * 24; M[o] = c; M[o + 1] = 0; M[o + 2] = -n; M[o + 3] = 0; M[o + 4] = 0; M[o + 5] = s; M[o + 6] = 0; M[o + 7] = 0; M[o + 8] = n; M[o + 9] = sl * s; M[o + 10] = c; M[o + 11] = 0; M[o + 12] = x; M[o + 13] = y; M[o + 14] = z; M[o + 15] = 1; this.inst[q] = va; this.inst[q + 1] = vb; this.inst[q + 2] = w; }
  /** opacity 0..1 and metres the person is drawn nearer than they are */
  fx(i, fade, bias = 0) { this.rowsI.mark(i); this.dim[i] = +(fade < .5); this.inst[i * 24 + 3] = this.id[i] + 64 * (Math.round(Math.min(1, Math.max(0, fade)) * 63) + 64 * Math.round(Math.min(2.5, Math.max(0, bias)) * 10)); }
  dispose() { for (const b of this.meshes) { this.ctx.scene.remove(b); b.geometry.dispose(); b._indirectTexture?.dispose(); } this.meshes[0]._matricesTexture.dispose(); this.instTex.dispose(); }
}
