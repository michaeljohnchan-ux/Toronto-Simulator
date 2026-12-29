// One physical material for every vehicle: albedo/AO, roughness/metal/clearcoat and lamp kind come from vertex attributes, paint and state from instance attributes.
//   iCol  rgb paint (linear) | iSt (lamp bit mask, wheel spin, steer, livery + 8*driver + seed)
import * as THREE from 'three';
let plates = null;
function plateTexture() {      // 32 Ontario-style plates: blue on white, four letters + three digits
  if (plates || typeof document === 'undefined') return plates; const c = document.createElement('canvas'); c.width = 1024; c.height = 1024; const g = c.getContext('2d'), A = 'ABCDEFHJKLMNPRSTVWXYZ', n = (s) => { s = Math.sin(s * 127.1) * 43758.5453; return s - Math.floor(s); };
  for (let i = 0; i < 32; i++) { const x = i % 4 * 256, y = (i >> 2) * 128; g.fillStyle = '#eef1f4'; g.fillRect(x, y, 256, 128); g.strokeStyle = '#9fb0c6'; g.lineWidth = 3; g.strokeRect(x + 5, y + 5, 246, 118); g.fillStyle = '#1b3f8f'; g.textAlign = 'center'; g.font = 'bold 20px Arial, sans-serif'; g.fillText('ONTARIO', x + 128, y + 27); g.font = '600 13px Arial, sans-serif'; g.fillText('YOURS TO DISCOVER', x + 128, y + 116); g.font = 'bold 62px "Arial Narrow", Arial, sans-serif'; const L = 'C' + A[n(i + 1) * 3 | 0] + A[n(i + 2) * 21 | 0] + A[n(i + 3) * 21 | 0], D = String(100 + n(i + 4) * 899 | 0); g.fillText(L, x + 77, y + 92, 122); g.fillText(D, x + 189, y + 92, 96); g.fillRect(x + 137, y + 66, 6, 12); }
  plates = new THREE.CanvasTexture(c); plates.colorSpace = THREE.SRGBColorSpace; plates.anisotropy = 8; return plates;
}
export const vehicleUniforms = { uSalt: { value: 0.1 }, uLamp: { value: 1 } };
export function vehicleMaterial(ctx, { glass = false, far = false, close = false } = {}) {
  const m = far ? new THREE.MeshStandardMaterial({ color: 0xffffff }) : new THREE.MeshPhysicalMaterial({ color: 0xffffff, clearcoat: 1, clearcoatRoughness: 0.035 }); m.name = 'vehicle' + (glass ? '-glass' : far ? '-far' : close ? '-close' : ''); if (glass) { m.transparent = true; m.depthWrite = false; } if (close) m.side = THREE.DoubleSide;
  const U = { uPlates: { value: plateTexture() }, ...vehicleUniforms, uNightV: ctx.env.uniforms.uNight };
  m.customProgramCacheKey = () => 'veh' + (+glass) + (+far) + (+close);
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
attribute vec4 aCol,aMat,aExt; attribute vec3 iCol; attribute vec4 iSt; varying vec4 vVA,vVM; varying vec3 vVP; varying vec3 vVQ; varying vec2 vVU; varying float vVE;`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
vec3 vPos=position; float wid=aExt.x, liv=floor(iSt.w), sd=fract(iSt.w), drv=step(7.5,liv); liv-=drv*8.;
if(wid>.5){ float c=cos(iSt.y),q=-sin(iSt.y); vec2 h=uv; vec2 a=vPos.yz-h; vPos.yz=h+vec2(a.x*c-a.y*q,a.x*q+a.y*c); objectNormal.yz=vec2(objectNormal.y*c-objectNormal.z*q,objectNormal.y*q+objectNormal.z*c);
  if(wid<2.5){ float px=(wid<1.5?-1.:1.)*aExt.w*.01, c2=cos(iSt.z), s2=sin(iSt.z); vec2 b=vPos.xz-vec2(px,h.y); vPos.xz=vec2(px,h.y)+vec2(b.x*c2+b.y*s2,-b.x*s2+b.y*c2); objectNormal.xz=vec2(objectNormal.x*c2+objectNormal.z*s2,-objectNormal.x*s2+objectNormal.z*c2); } }
else if(aExt.w>.5&&drv<.5) vPos=vec3(0.,.5,0.);
vVA=vec4(pow(aCol.rgb,vec3(2.2)),aCol.a); vVM=aMat; if(aExt.z>.5){ vVA.rgb=iCol; if(aExt.z>1.5&&liv>.5&&liv<1.5) vVA.rgb=vec3(.004,.10,.035); }
vVP=position; vVU=uv; float bit=aExt.y>.5?floor(mod(iSt.x/exp2(aExt.y-1.),2.)):0., tl=mod(floor(iSt.x/2.),2.); vVE=aExt.y; vVQ=vec3(bit,aExt.y>2.5&&aExt.y<3.5?tl:0.,sd);`)
      .replace('#include <begin_vertex>', 'vec3 transformed=vPos;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying vec4 vVA,vVM; varying vec3 vVP; varying vec3 vVQ; varying vec2 vVU; varying float vVE; uniform sampler2D uPlates; uniform float uSalt,uLamp,uNightV; float vSalt;
float vh(vec2 p){p=fract(p*vec2(.1031,.1030));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x);} float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(vh(i),vh(i+vec2(1,0)),f.x),mix(vh(i+vec2(0,1)),vh(i+vec2(1,1)),f.x),f.y);}`)
      .replace('#include <map_fragment>', `diffuseColor.rgb=vVA.rgb; if(vVE>9.5&&vVE<10.5){ float k=floor(vVQ.z*32.); diffuseColor.rgb=texture2D(uPlates,(vec2(mod(k,4.),7.-floor(k/4.))+vVU)/vec2(4.,8.)).rgb; }
vec2 sq=vec2(vVP.z*1.7+vVQ.z*40.,vVP.y*3.); vSalt=clamp(uSalt*(.35+.65*vVQ.z)*(1.35-vVP.y*1.15+.5*vn(sq*2.))*(.55+.75*vn(sq*vec2(1.,.35)+3.)),0.,.85); vec3 sc=mix(vec3(.10,.085,.065),vec3(.46,.45,.43),step(.35,uSalt)); ${glass ? 'vSalt*=.25;' : ''} diffuseColor.rgb=mix(diffuseColor.rgb,sc,vSalt);
${close ? 'if(!gl_FrontFacing) diffuseColor.rgb=vec3(.012);' : ''}${glass ? 'diffuseColor.a=mix(.46,.72,step(.6,vVP.z));' : ''}`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(vVM.x,.85,vSalt);').replace('#include <metalnessmap_fragment>', 'float metalnessFactor=vVM.y*(1.-vSalt);')
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
#ifdef USE_CLEARCOAT
material.clearcoat*=vVM.z*(1.-vSalt)${close ? '*(gl_FrontFacing?1.:0.)' : ''};
#endif`)
      .replace('#include <aomap_fragment>', '#include <aomap_fragment>\nreflectedLight.indirectDiffuse*=vVA.a; reflectedLight.indirectSpecular*=mix(vVA.a*vVA.a,1.,.25);')
      .replace('#include <emissivemap_fragment>', `{ int k=int(vVE+.5); vec3 e=vec3(0.); float on=vVQ.x; if(k==1) e=vec3(1.,.93,.8)*13.*on; else if(k==11) e=vec3(1.,.97,.93)*5.*on; else if(k==2||k==3) e=vec3(1.,.012,.006)*(on*(k==3?mix(.75,2.6,uNightV):.7)+vVQ.y*mix(.25,.6,uNightV)); else if(k==4||k==5) e=vec3(1.,.3,.01)*3.5*on; else if(k==6) e=vec3(1.,.95,.88)*4.*on; else if(k==7) e=vec3(1.,.02,.02)*16.*on; else if(k==8) e=vec3(.03,.12,1.)*18.*on; else if(k==9) e=vec3(1.,.82,.45)*(.15+1.6*uNightV)*on; else if(k==10) e=diffuseColor.rgb*.25*uNightV; totalEmissiveRadiance+=e*uLamp; }`);
    if (glass) s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', `{ float b=diffuseColor.a, sp=clamp(max(totalSpecular.r,max(totalSpecular.g,totalSpecular.b))
#ifdef USE_CLEARCOAT
+max(clearcoatSpecularIndirect.g,clearcoatSpecularDirect.g)*.05
#endif
,0.,1.); diffuseColor.a=b+(1.-b)*sp; }
#include <opaque_fragment>`);
  };
  return ctx.materials.register(m, { snow: !glass, wet: false, translucent: glass });
}
