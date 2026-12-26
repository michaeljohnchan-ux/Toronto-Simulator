import * as THREE from 'three';
import { patchFragment, PARS } from './glsl.js';
import { sharedUniforms, uniformsOnly } from './shared.js';
import { K } from './consts.js';
const VPARS = /* glsl */`
attribute vec2 aCell, aSize; attribute vec4 aWin, aKind, aCol;
varying vec3 vBP; varying vec4 vBU; flat varying vec3 vBN; flat varying vec2 vBS; flat varying vec4 vBW, vBK, vBC;`;
const VMAIN = /* glsl */`
vBP = (modelMatrix * vec4(position, 1.)).xyz; vBU = vec4(uv, aCell / 64.); vBN = normal; vBS = aSize * .01; vBW = aWin; vBK = aKind; vBC = vec4(pow(aCol.rgb, vec3(2.2)), aCol.a);`;
const FPARS = /* glsl */`
varying vec3 vBP; varying vec4 vBU; flat varying vec3 vBN; flat varying vec2 vBS; flat varying vec4 vBW, vBK, vBC;`;
const FSET = /* glsl */`
bP = vBP; bNg = normalize(vBN); bUv = vBU.xy; bC = vBU.zw; bCS = max(vBS, vec2(.05)); bFw = max(fwidth(vBU.zw), vec2(1e-4)); bPx = max(fwidth(vBU.xy), vec2(1e-4)); bWr = vBW; bK = int(vBK.x + .5); bLy = int(vBK.y + .5); bSd = floor(vBK.z + .5); bFl = int(vBK.w + .5); bTint = vBC.rgb; { int m = int(vBC.a * 255. + .5); bFrI = min(m & 15, 11); bGlI = min(m >> 4, 9); } bGT = bGlassT[bGlI]; bGR = bGlassR[bGlI]; bGF = bGlassF[bGlI]; bFC = bFrameC[bFrI];`;

export function tileMaterial(ctx) {
  const S = sharedUniforms(ctx), m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 1 }); m.name = 'buildings';
  m.onBeforeCompile = (s) => { Object.assign(s.uniforms, uniformsOnly(S)); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + VPARS).replace('#include <begin_vertex>', '#include <begin_vertex>\n' + VMAIN); patchFragment(s, FPARS, FSET); };
  m.customProgramCacheKey = () => 'btile'; return ctx.materials.register(m, { wet: true, snow: true });
}
/** glass guards, pickets, railings: blended, coverage computed analytically so nothing shimmers */
export function guardMaterial(ctx) {
  const S = sharedUniforms(ctx), m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 1, transparent: true, depthWrite: false, side: THREE.DoubleSide }); m.name = 'building-guards';
  m.onBeforeCompile = (s) => { Object.assign(s.uniforms, uniformsOnly(S)); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + VPARS).replace('#include <begin_vertex>', '#include <begin_vertex>\n' + VMAIN);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${PARS}\n${FPARS}`).replace('#include <map_fragment>', `#include <map_fragment>
${FSET} float px = max(bPx.x, bPx.y), a = 1.; vec2 q = bUv, g = bCS; float h = g.y - q.y, rl = bline(h - .025, .025, px); vec3 col = bTint; gRough = .5; gMetal = .1; gGlass = 0.;
if (bK == ${K.GLASSGUARD}) { float post = bline(abs(fract(q.x / 1.4 + .5) - .5) * 1.4, .02, px); float fr = max(rl, max(post, bline(q.y - .04, .04, px))); a = mix(.34, 1., fr); col = mix(bTint * .30, vec3(.42), fr); gRough = mix(.06, .4, fr); gGlass = 1. - fr; }
else { float s = bK == ${K.BALUSTER} ? .13 : .11, w = bK == ${K.BALUSTER} ? .3 : .14; float b = bcov(q.x / s, clamp(bPx.x / s, .001, 1.), 0., w); a = max(max(b * step(.06, q.y), rl), bline(q.y - .09, .025, px)); }
diffuseColor = vec4(col, a);`)
      .replace('#include <roughnessmap_fragment>', '#define roughness gRough\n#include <roughnessmap_fragment>\n#undef roughness').replace('#include <metalnessmap_fragment>', '#define metalness gMetal\n#include <metalnessmap_fragment>\n#undef metalness')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularColorBlended = mix(material.specularColorBlended, vec3(.1), gGlass);')
      .replace('#include <opaque_fragment>', '#include <opaque_fragment>\ngl_FragColor.a = clamp(a + gGlass * dot(reflectedLight.indirectSpecular + reflectedLight.directSpecular, vec3(.33)), 0., 1.);'); };
  m.customProgramCacheKey = () => 'bguard'; return ctx.materials.register(m, { wet: false, snow: false });
}
