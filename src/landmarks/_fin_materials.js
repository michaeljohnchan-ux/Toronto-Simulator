import * as THREE from 'three';
let GOLD = null;
/** Gold-coated mirror glass for metric UVs: panes with slightly different tilt, thin bronze joints, and offices lit floor by floor at night. */
export function goldGlass(ctx, { floor = 3.86, bay = 1.52 } = {}) {
  if (GOLD) return GOLD; const m = GOLD = new THREE.MeshStandardMaterial({ color: 0xe2a536, metalness: .82, roughness: .16 }); m.defines = { USE_UV: '' }; m.name = 'gold-glass';
  m.onBeforeCompile = (s) => {
    s.uniforms.uNight = ctx.env.uniforms.uNight; s.uniforms.gCell = { value: new THREE.Vector2(bay, floor) };
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
uniform float uNight; uniform vec2 gCell; vec2 gId; float gJ, gFar;
float gH(vec2 p){p=fract(p*vec2(.1031,.1030));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x);}`)
      .replace('#include <map_fragment>', `vec2 gq=vUv/gCell, gw=fwidth(gq)+1e-5; gId=floor(gq); vec2 gf=fract(gq); gFar=clamp(max(gw.x,gw.y)*1.6-.4,0.,1.);
vec2 ge=min(gf,1.-gf)*gCell; float gp=max(gw.x*gCell.x,gw.y*gCell.y); gJ=mix(1.-smoothstep(.03,.03+gp,min(ge.x,ge.y)),.08,gFar);
float gSp=mix(smoothstep(.3-gw.y,.3+gw.y,gf.y),.7,gFar); diffuseColor.rgb*=mix(.8,1.,gSp)*(1.-.6*gJ)*mix(.88+.2*gH(gId),1.,gFar);`)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal=normalize(normal+(vec3(gH(gId+7.),gH(gId+13.),gH(gId+29.))-.5)*.035*(1.-gFar));')
      .replace('#include <emissivemap_fragment>', `{ vec2 z=vec2(floor(gId.x/4.),gId.y); float on=step(.52,mix(gH(z),gH(vec2(gId.y,3.)),.4)); totalEmissiveRadiance+=vec3(1.,.66,.28)*mix(on*gSp*(1.-gJ)*(.5+.5*gH(gId)),.3,gFar)*uNight*.9; }`);
  };
  return ctx.materials.register(m);
}
