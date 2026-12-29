import * as THREE from 'three';
import * as G from './glsl.js';
/** Lit material + matching shadow caster. kind 'mesh' | 'imp'; uLod = (fade in from, to, fade out from, to) metres. */
export function treeMaterial(ctx, kind, uniforms, lod) {
  const uLod = { value: new THREE.Vector4(...lod) }, uLodShadow = { value: new THREE.Vector4(0, -1, 1e8, 1e9) }, V = kind === 'mesh' ? G.MESH_VERT : G.IMP_VERT, F = kind === 'mesh' ? G.MESH_FRAG : G.IMP_FRAG;
  const vert = (s, lit) => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + V);
    if (lit) s.vertexShader = s.vertexShader.replace('#include <beginnormal_vertex>', 'vegMain(); vec3 objectNormal=vegN;').replace('#include <begin_vertex>', 'vec3 transformed=vegP;').replace('#include <worldpos_vertex>', `#include <worldpos_vertex>\n${kind === 'imp' ? 'vViewPosition-=(viewMatrix*vec4(vegShift,0.)).xyz;' : ''}`); else s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', 'vegMain(); vec3 transformed=vegP;').replace('void main() {', 'varying vec3 vVp; void main() {').replace('#include <project_vertex>', '#include <project_vertex>\nvVp=-mvPosition.xyz;'); };
  const mat = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 1, metalness: 0 }); mat.name = 'veg-' + kind; mat.userData.samplers = kind === 'mesh' ? 3 : 2; mat.envMapIntensity = .8;
  mat.onBeforeCompile = (s) => { Object.assign(s.uniforms, uniforms, { uLod }); vert(s, true); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + F).replace('#include <map_fragment>', 'vegFrag(diffuseColor,vViewPosition);').replace('#include <roughnessmap_fragment>', 'float roughnessFactor=vegRough;')
    .replace('#include <normal_fragment_maps>', kind === 'mesh' ? '{ vec3 q=vNormal; normal=vegNormal(dot(q,q)>1e-5?normalize(q):vec3(0.,0.,1.),vViewPosition); nonPerturbedNormal=normal; }' : 'normal=vegNormal(normal,vViewPosition); nonPerturbedNormal=normal;').replace('#include <lights_physical_pars_fragment>', '#include <lights_physical_pars_fragment>\n' + G.LIGHT).replace('#include <aomap_fragment>', '#include <aomap_fragment>\n{ float a=mix(.25,1.,vegAO); reflectedLight.indirectDiffuse*=a; reflectedLight.indirectSpecular*=a*mix(.7,.45,vegLeaf); reflectedLight.indirectDiffuse+=reflectedLight.indirectDiffuse*vec3(.05,.08,.02)*vegLeaf; }'); };
  mat.customProgramCacheKey = () => 'veg-' + kind; ctx.materials.register(mat, { snow: false, wet: .25, translucent: true });
  const depth = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide }); depth.onBeforeCompile = (s) => { Object.assign(s.uniforms, uniforms, { uLod: uLodShadow }); vert(s, false); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vVp;\n' + F).replace('#include <map_fragment>', 'vegFrag(diffuseColor,vVp);');
    if (kind === 'imp') {      // a flat picture of a tree throws a round shadow: its depth bulges towards the light, leaf by leaf, so that the crown shades itself like the real mesh
      s.vertexShader = s.vertexShader.replace('varying vec3 vVp;', 'varying vec3 vVp; flat varying float vBulge;').replace('vVp=-mvPosition.xyz;', `vVp=-mvPosition.xyz;
#ifdef USE_REVERSED_DEPTH_BUFFER
vBulge=projectionMatrix[2][2];
#else
vBulge=.5*projectionMatrix[2][2];
#endif
vBulge*=projectionMatrix[3][3]>.5?uMod[int((iB.w+.5)/32.)].y*iB.x*.62:0.;`);
      s.fragmentShader = s.fragmentShader.replace('varying vec3 vVp;', 'varying vec3 vVp; flat varying float vBulge; float vegHash=0.;').replace(/\}\s*$/, 'gl_FragDepth=clamp(gl_FragCoord.z+vBulge*sqrt(max(0.,1.-1.2*dot(vF0,vF0)))*(.45+.55*vegHash),0.,1.); }').replace('A.rgb*=ia; B*=ia;', 'A.rgb*=ia; B*=ia; vegHash=fract(A.g*17.3);');
    } }; depth.customProgramCacheKey = () => 'vegd2-' + kind;
  return { mat, depth, uLod, uLodShadow };
}
