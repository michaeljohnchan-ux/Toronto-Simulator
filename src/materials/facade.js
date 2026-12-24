import * as THREE from 'three';
/** createFacade(ctx, opts): window-wall material for metric UVs (u metres along the wall, v metres above ground).
 *  STABLE API used by every landmark; the buildings-render module owns and improves the implementation.
 *  opts: floor (storey height m), bay (window module m), frame [horizontal, vertical] mullion size m, spandrel (0..1 share of the storey that is opaque),
 *  glass (hex tint), wall (hex colour of frame/spandrel), wallTex (pbr set name | null), reflect 0..1, metal 0..1, litRatio 0..1 (offices lit at night), litColor hex,
 *  base (v offset m), seed */
export function createFacade(ctx, opts = {}) {
  const o = { floor: 3.8, bay: 1.5, frame: [0.08, 0.1], spandrel: 0.28, glass: 0x38505c, wall: 0x9aa0a4, reflect: 0.9, metal: 0.2, rough: 0.5, litRatio: 0.4, litColor: 0xffd9a0, base: 0, seed: 1, ...opts };
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 1 }); m.defines = { USE_UV: '' }; m.name = 'facade';
  const U = { fA: { value: new THREE.Vector4(o.floor, o.bay, o.spandrel, o.base) }, fB: { value: new THREE.Vector4(o.frame[0], o.frame[1], o.litRatio, o.seed) }, fC: { value: new THREE.Vector4(o.reflect, o.metal, o.rough, 0) }, fGlass: { value: new THREE.Color(o.glass) }, fWall: { value: new THREE.Color(o.wall) }, fLit: { value: new THREE.Color(o.litColor) }, uNight: ctx.env.uniforms.uNight };
  m.userData.facade = U;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
uniform vec4 fA,fB,fC; uniform vec3 fGlass,fWall,fLit; uniform float uNight; float fGl; vec2 fCell;
float fh(vec2 p){p=fract(p*vec2(.1031,.1030));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x);}`)
      .replace('#include <map_fragment>', `vec2 fq=vec2(vUv.x/fA.y,(vUv.y-fA.w)/fA.x); fCell=floor(fq); vec2 ff=fract(fq), fw=fwidth(fq)+1e-5;
vec2 mu=vec2(fB.y/fA.y,fB.x/fA.x)*.5; vec2 e=smoothstep(mu-fw,mu+fw,ff)*smoothstep(mu-fw,mu+fw,1.-ff); float sp=smoothstep(fA.z-fw.y,fA.z+fw.y,ff.y);
fGl=mix(e.x*e.y*sp,(1.-fA.z)*.9,clamp(max(fw.x,fw.y)*1.5-.5,0.,1.)); diffuseColor.rgb=mix(fWall,fGlass*.35,fGl);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(fC.z,.06+.05*fh(fCell+fB.w),fGl);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor=mix(fC.y,fC.x,fGl);')
      .replace('#include <emissivemap_fragment>', `{float r=fh(fCell*vec2(.37,1.)+fB.w*7.3),r2=fh(fCell+3.1);float on=step(1.-fB.z,mix(r,fh(vec2(fCell.y,fB.w)),.45));totalEmissiveRadiance+=fLit*fGl*on*(.35+.65*r2)*uNight*1.6;}`);
  };
  return ctx.materials.register(m);
}
