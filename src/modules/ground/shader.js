import { MarkShader } from './marks.glsl.js';
/** texture array layers */
export const LAYERS = ['asphalt', 'asphalt_worn', 'concrete', 'sidewalk', 'interlock', 'granite_pavers', 'cobble', 'brick_paving', 'grass', 'dirt', 'gravel', 'sand', 'forest_floor', 'ballast', 'turf', 'wood_planks'];
export const METRES = [3, 3, 4, 3, 2, 2, 2, 2, 3, 3, 2, 3, 3, 2, 3, 2];
const L = Object.fromEntries(LAYERS.map((k, i) => [k, i]));
// class -> [layer, target albedo r,g,b (linear), roughness scale, normal strength]
const T = {
  0: ['dirt', .05, .055, .045, 1, .6], 1: ['asphalt', .078, .079, .081, 1, 1], 2: ['asphalt', .078, .079, .081, 1, 1], 3: ['asphalt_worn', .12, .119, .116, 1, 1], 4: ['asphalt_worn', .115, .114, .112, 1, 1], 5: ['asphalt', .08, .08, .081, 1, 1], 6: ['asphalt_worn', .118, .117, .115, 1, 1], 7: ['asphalt_worn', .115, .114, .112, 1, 1],
  8: ['sidewalk', .232, .224, .208, 1, .8], 9: ['concrete', .225, .218, .203, 1, .7], 10: ['concrete', .28, .271, .252, 1, .6], 11: ['concrete', .235, .227, .211, 1, .7], 12: ['interlock', .27, .25, .225, 1, 1], 13: ['grass', .062, .088, .024, 1, 1], 14: ['grass', .066, .094, .026, 1, 1], 15: ['turf', .05, .088, .022, 1, 1], 16: ['asphalt', .1, .13, .12, .95, .4],
  17: ['sand', .42, .36, .26, 1, .8], 18: ['dirt', .2, .155, .11, 1, 1], 19: ['gravel', .24, .225, .2, 1, 1], 20: ['ballast', .15, .138, .125, 1, 1], 21: ['forest_floor', .075, .062, .036, 1, 1], 22: ['asphalt', .085, .085, .084, 1, .9], 23: ['gravel', .26, .225, .18, 1, .8], 24: ['concrete', .195, .191, .18, 1, .7], 25: ['asphalt', .078, .079, .081, 1, 1], 26: ['asphalt', .1, .1, .1, 1, .8],
  27: ['sidewalk', .24, .231, .215, 1, .8], 28: ['dirt', .062, .045, .03, 1, 1], 29: ['concrete', .33, .318, .293, 1, .7], 30: ['wood_planks', .25, .19, .13, 1, 1], 31: ['concrete', .3, .3, .3, 1, 0], 32: ['ballast', .15, .138, .125, 1, 1], 33: ['asphalt', .2, .07, .05, 1, .5], 34: ['gravel', .27, .26, .245, 1, 1], 35: ['asphalt', .16, .157, .15, 1, .7], 36: ['concrete', .215, .21, .198, 1, .7], 37: ['asphalt', .27, .085, .055, 1, .5], 38: ['sidewalk', .24, .231, .215, 1, .8], 39: ['concrete', .25, .241, .222, 1, .8],
};
const n = 40, f = (v) => { const s = v.toFixed(4); return s; };
const TAB = `const vec4 gTA[${n}]=vec4[${n}](${Array.from({ length: n }, (_, i) => `vec4(${f(T[i][1])},${f(T[i][2])},${f(T[i][3])},${f(T[i][4])})`).join(',')});
const vec2 gTB[${n}]=vec2[${n}](${Array.from({ length: n }, (_, i) => `vec2(${L[T[i][0]]}.,${f(T[i][5])})`).join(',')});
const float gM[${METRES.length}]=float[${METRES.length}](${METRES.map(v => f(1 / v)).join(',')});`;

export function patch(mat, uni) {
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uni);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nin uint aMat; in vec2 aST; flat out uint vMat; out vec2 vST; out vec3 vGW; out vec3 vGN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvMat=aMat; vST=aST; vGW=(modelMatrix*vec4(position,1.)).xyz; vGN=normal;')
      .replace('#include <project_vertex>', `#include <project_vertex>
{ uint c=aMat&255u,v=(aMat>>8)&63u; bool dr=c==5u&&(aMat&8192u)!=0u;     // things laid on the pavement: pulled towards the eye by a few thousandths of the distance (in view space, so it holds with the reversed depth buffer too)
  if(c==31u||c==10u||dr||(c==28u&&v>0u)){ float k=c==31u?.0014:dr||(c==10u&&v==2u)||c==28u?.0011:.0008; vec4 b=projectionMatrix*vec4(mvPosition.xyz*(1.-k),1.); gl_Position.z=b.z/b.w*gl_Position.w; } }`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
flat in uint vMat; in vec2 vST; in vec3 vGW; in vec3 vGN;
uniform highp sampler2DArray gA; uniform highp sampler2DArray gN; uniform sampler2D gW; uniform highp sampler2D gP; uniform sampler2D gFar; uniform vec4 gFarT; uniform vec4 gSeason; uniform float gNear;
${TAB}
${MarkShader}`)
      .replace('#include <map_fragment>', '#include <map_fragment>\nGround G=groundShade(); diffuseColor.rgb=G.c;')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=G.r;')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor=G.m;')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal=normalize((viewMatrix*vec4(G.n,0.)).xyz);');
  };
  mat.customProgramCacheKey = () => 'ground16';
}
