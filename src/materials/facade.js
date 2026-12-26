import * as THREE from 'three';
import { patchFragment } from '../modules/buildings/glsl.js';
import { sharedUniforms, uniformsOnly } from '../modules/buildings/shared.js';
import { K, L } from '../modules/buildings/consts.js';
/** createFacade(ctx, opts): window-wall material for metric UVs (u metres along the wall, v metres above ground). Same glass, interiors, city reflections and
 *  night windows as the generic buildings (src/modules/buildings/glsl.js).
 *  STABLE API used by every landmark; the buildings-render module owns and improves the implementation.
 *  opts: floor (storey height m), bay (window module m), frame [horizontal, vertical] mullion size m, spandrel (0..1 share of the storey that is opaque),
 *  glass (hex tint), wall (hex colour of frame/spandrel), wallTex (pbr set name | null), reflect 0..1, metal 0..1, rough, litRatio 0..1 (offices lit at night), litColor hex,
 *  base (v offset m), seed */
const PARS = `uniform vec4 fA, fB, fC, fD; uniform vec3 fGlass, fWall, fLit;`;
const SET = `bP = cameraPosition + (vec4(-vViewPosition, 0.) * viewMatrix).xyz; bNg = normalize((vec4(vNormal, 0.) * viewMatrix).xyz); if (!gl_FrontFacing) bNg = -bNg;
bUv = vUv; bC = vec2(vUv.x / fA.y, (vUv.y - fA.w) / fA.x); bCS = fA.yx; bFw = max(fwidth(bC), vec2(1e-4)); bPx = max(fwidth(vUv), vec2(1e-4)); bWr = vec4(0., fA.z, 1., 1. - min(.2, fB.x * .5 / fA.x)); bK = ${K.CURT}; bLy = int(fD.x + .5); bFl = 0; bSd = floor(fB.w * 37. + .5); bTint = fWall; bFrI = 0; bGlI = 0;
bHw = fB.y * .5; bRat = fB.z; bLamp = mix(vec3(1., .86, .66), fLit, .6); { float mx = max(max(fGlass.r, fGlass.g), max(fGlass.b, .02)); vec3 hue = fGlass / mx; bGT = hue * clamp(.18 + mx * 1.5, 0., .85); bGR = mix(vec3(1.), hue, .45); } bGF = .07 + .27 * fC.x; bFC = fWall;`;
export function createFacade(ctx, opts = {}) {
  const o = { floor: 3.8, bay: 1.5, frame: [0.08, 0.1], spandrel: 0.28, glass: 0x38505c, wall: 0x9aa0a4, wallTex: null, reflect: 0.9, metal: 0.2, rough: 0.5, litRatio: 0.4, litColor: 0xffd9a0, base: 0, seed: 1, ...opts };
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 1 }); m.defines = { USE_UV: '' }; m.name = 'facade'; const S = sharedUniforms(ctx);
  const U = { fA: { value: new THREE.Vector4(o.floor, o.bay, o.spandrel, o.base) }, fB: { value: new THREE.Vector4(o.frame[0], o.frame[1], o.litRatio, o.seed) }, fC: { value: new THREE.Vector4(o.reflect, o.metal, o.rough, 0) }, fD: { value: new THREE.Vector4(L[o.wallTex] ?? L.metal_panel, o.wallTex ? 1 : 0, 0, 0) },
    fGlass: { value: new THREE.Color(o.glass) }, fWall: { value: new THREE.Color(o.wall) }, fLit: { value: new THREE.Color(o.litColor) } };
  m.userData.facade = U;
  m.onBeforeCompile = (s) => { Object.assign(s.uniforms, uniformsOnly(S), U); patchFragment(s, PARS, SET, 'if (fD.y < .5) { gMetal = max(gMetal, fC.y * (1. - gGlass)); gRough = mix(fC.z, gRough, gGlass); }'); };
  m.customProgramCacheKey = () => 'bfacade';
  return ctx.materials.register(m);
}
