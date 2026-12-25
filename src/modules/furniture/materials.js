import * as THREE from 'three';
import { makeAtlas, makeMesh } from './atlas.js';
import { R, ATLAS } from './layout.js';
const NOISE = `float fuH(vec3 p){ p=fract(p*.3183099+.1); p*=17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float fuN(vec3 x){ vec3 i=floor(x),f=fract(x); f=f*f*(3.-2.*f); return mix(mix(mix(fuH(i),fuH(i+vec3(1,0,0)),f.x),mix(fuH(i+vec3(0,1,0)),fuH(i+vec3(1,1,0)),f.x),f.y),mix(mix(fuH(i+vec3(0,0,1)),fuH(i+vec3(1,0,1)),f.x),mix(fuH(i+vec3(0,1,1)),fuH(i+vec3(1,1,1)),f.x),f.y),f.z); }`;
const VS = (s) => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aC; attribute vec4 aP; attribute vec2 aU; varying vec3 vFC; varying vec4 vFP; varying vec2 vFU; varying vec3 vFW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvFC=aC.rgb*aC.rgb; vFP=aP; vFU=aU; vFW=transformed;'); };
export function makeMaterials(ctx) {
  const u = ctx.env.uniforms, atlas = makeAtlas(ctx.renderer), mesh = makeMesh(), U = { uFA: { value: atlas }, uNight: u.uNight, uTime: u.uTime };
  const solid = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 1 }); solid.onBeforeCompile = (s) => { Object.assign(s.uniforms, { uFA: U.uFA, uNight: U.uNight, uTime: U.uTime }); VS(s);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${NOISE}\nuniform sampler2D uFA; uniform float uNight,uTime; varying vec3 vFC; varying vec4 vFP; varying vec2 vFU; varying vec3 vFW; vec3 fuE; float fuR,fuM;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      { float k=floor(vFP.z*255.+.5),id=vFP.w; vec3 c=vFC,w=vFW; fuR=vFP.x; fuM=vFP.y; fuE=vec3(0.); float fw=fwidth(w.y)+fwidth(w.x)+fwidth(w.z),fine=1.-smoothstep(.01,.12,fw),mid=1.-smoothstep(.1,.8,fw); float n=mix(.5,fuN(w*vec3(3.1,1.1,3.1)),mid);
        if(k<.5){ c*=.88+.24*n; fuR+=.16*(n-.5); c=mix(c,vec3(.16,.145,.12),.22*fine*smoothstep(.62,.85,fuN(w*9.))); }
        else if(k<1.5||(k>10.5&&k<11.5&&false)){ float g=fuN(w*38.); c*=.78+.34*n+.16*(g-.5)*fine; c*=1.-.22*smoothstep(.55,.8,fuN(w*vec3(7.,.45,7.)))*mid; }
        else if(k<2.5){ float g=fuN(vec3(vFU.x*42.,vFU.y*1.3,2.)),h=fuN(vec3(vFU.x*95.,vFU.y*3.,7.)); c*=mix(1.,.5+.75*g,mid)*mix(1.,.72+.45*h,fine); c=mix(c,vec3(.045,.032,.024),.5*smoothstep(1.8,0.,w.y-w.y)*g); c*=.8+.4*id; }
        else if(k<4.5){ vec4 t=texture2D(uFA,vFU); c*=t.rgb*(.93+.1*n); if(k>3.5) fuE=c*(.05+2.2*smoothstep(.25,.6,uNight)); fuR=.35; }
        else if(k<6.5||(k>14.5&&k<15.5)){ float l=smoothstep(.0,.05,uNight-.26-.22*id); bool gl=k>14.5; vec3 wc=vec3(1.,.50,.17),lc=vec3(1.,.86,.68); vec3 e=(k>5.5&&!gl)?lc:wc; if(gl&&vFP.w>0.002&&vFP.w<.006) e=lc; float fl=step(.985,id)*step(.6,fuH(vec3(floor(uTime*9.),id*9.,1.))); fuE=e*l*(gl?6.:26.)*(1.-fl); c=mix(c,vec3(.8),.4); fuM=0.; fuR=.25; }
        else if(k<7.5){ float g=fuN(w*26.); c*=.84+.22*n+.14*(g-.5)*fine; fuR+=.22*(n-.5)+.1*(g-.5)*fine; }
        else if(k<8.5){ float g=fuN(w*30.); c*=.85+.3*n; fuR+=.14*g*fine; c=mix(c,vec3(.17,.075,.03),.55*fine*smoothstep(.7,.86,fuN(w*8.+3.))); }
        else if(k<9.5){ float a=fuN(w*17.),b=fuN(w*41.); c*=mix(.8,.32+1.25*a*(.55+.9*b),mid); c.r*=.85+.4*n; }
        else if(k<10.5) fuE=vec3(1.,.05,.02)*(.3+6.*uNight);
        else if(k<11.5) fuE=vec3(1.,.55,.06)*step(.5,fract(uTime*.9+step(.5,fract(w.x*.5))*.5))*(1.5+5.*uNight);
        else if(k<12.5){ vec2 b=vFU/vec2(.215,.075); b.x+=.5*mod(floor(b.y),2.); vec2 f=fract(b); float m=step(.05,f.x)*step(.13,f.y); vec3 br=c*(.7+.6*fuH(vec3(floor(b),3.))); c=mix(c*.98,mix(vec3(.42,.4,.37),br,m),mid); }
        else if(k<13.5){ float g=fuN(vec3(vFU.x*3.+w.x*2.,vFU.y*46.+w.z*30.,id*9.)); c*=.66+.6*mix(.5,g,fine)+.12*(id-.5); }
        else if(k>15.5){ c*=.6+.8*fuN(w*25.); }
        diffuseColor.rgb=c; fuR=clamp(fuR,.04,1.); }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=fuR;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor=fuM;').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=fuE;'); };
  const glass = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.06, metalness: 0, transparent: true, opacity: 0.2, depthWrite: false }); glass.onBeforeCompile = (s) => { VS(s); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vFC; varying vec4 vFP; varying vec2 vFU; varying vec3 vFW;').replace('#include <color_fragment>', 'diffuseColor.rgb=vFC;'); };
  const net = new THREE.MeshStandardMaterial({ roughness: 0.6, metalness: 0.2, transparent: true, depthWrite: false, side: THREE.DoubleSide }); net.onBeforeCompile = (s) => { s.uniforms.uFA = U.uFA; s.uniforms.uFM = { value: mesh }; VS(s); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uFA,uFM; varying vec3 vFC; varying vec4 vFP; varying vec2 vFU; varying vec3 vFW;').replace('#include <color_fragment>', 'float k=vFP.z*255.; vec4 t=k>2.5?texture2D(uFA,vFU):vec4(vFC,texture2D(uFM,vFU*2.).a*.92); diffuseColor=vec4(k>2.5?t.rgb*.7:t.rgb,t.a); if(diffuseColor.a<.02) discard;'); };
  const uPx = { value: 0.001 }, wire = new THREE.MeshStandardMaterial({ roughness: 0.55, metalness: 0, transparent: true, depthWrite: false, side: THREE.DoubleSide }); wire.onBeforeCompile = (s) => { s.uniforms.uPx = uPx;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aT; attribute vec4 aW; uniform float uPx; varying vec2 vW; varying float vWs;').replace('#include <beginnormal_vertex>', 'vec3 objectNormal=normalize(cameraPosition-(modelMatrix*vec4(position,1.)).xyz);\n#ifdef USE_TANGENT\nvec3 objectTangent=vec3(1.,0.,0.);\n#endif').replace('#include <begin_vertex>', `vec3 transformed=position; { vec3 tc=cameraPosition-(modelMatrix*vec4(position,1.)).xyz; float d=length(tc),r=aW.x*255./4000.,h=max(r,.62*d*uPx); vec3 sd=normalize(cross(aT.xyz,tc)+vec3(1e-5)); transformed+=sd*sign(aT.w)*h; vW=vec2(clamp(r/h,0.,1.),aW.y); vWs=sign(aT.w); }`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vW; varying float vWs;').replace('#include <color_fragment>', 'diffuseColor=vec4(vec3(vW.y*vW.y),vW.x*(1.-.35*vWs*vWs*(1.-vW.x)));'); };
  const lens = new THREE.MeshBasicMaterial({ color: 0xffffff }); const rc = (n) => { const r = R[n]; return `vec4(${r[0] / ATLAS},${1 - (r[1] + r[3]) / ATLAS},${r[2] / ATLAS},${r[3] / ATLAS})`; };
  lens.onBeforeCompile = (s) => { Object.assign(s.uniforms, { uFA: U.uFA, uNight: U.uNight });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 iP; attribute vec3 iK; attribute float iS; varying vec2 vL; varying vec3 vLK; varying float vLS;').replace('#include <begin_vertex>', 'vec3 transformed=vec3(position.xy*iK.y,0.); { float c=cos(iP.w),n=sin(iP.w); transformed=vec3(transformed.x*c,transformed.y,-transformed.x*n)+iP.xyz; } vL=position.xy; vLK=iK; vLS=iS;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uFA; uniform float uNight; varying vec2 vL; varying vec3 vLK; varying float vLS; float fuG(vec4 r,vec2 p){ return textureLod(uFA,r.xy+r.zw*p,0.).r; }')
      .replace('#include <color_fragment>', `{ float k=vLK.x; vec3 c; float on=step(.5,vLS),gain=mix(5.,3.2,uNight); if(k<2.5){ float r=length(vL); if(r>1.) discard; vec3 col=k<.5?vec3(1.,.035,.02):k<1.5?vec3(1.,.42,.0):vec3(.02,1.,.42); float hex=.82+.18*sin(vL.x*34.)*sin(vL.y*34.); c=mix(col*.035+.01,col*gain*hex*(1.15-.55*r*r),on); }
        else if(k<3.5){ vec2 p=vL*.5+.5; c=vec3(.006); if(vLS>.5&&vLS<1.5) c+=vec3(1.)*gain*.8*fuG(${rc('walk')},p); else if(vLS>1.5) c+=vec3(1.,.22,.02)*gain*.8*fuG(${rc('hand')},p); }
        else { c=vec3(.006); if(vLS>.5){ vec2 p=vL*.5+.5; float n=floor(vLS+.5),d=p.x<.5?floor(n/10.):mod(n,10.); if(!(p.x<.5&&d<.5)){ vec4 q=${rc('digits')}; q.z*=.1; q.x+=q.z*d; c+=vec3(1.,.3,.03)*gain*fuG(q,vec2(fract(p.x*2.)*.8+.1,p.y)); } } } diffuseColor=vec4(c,1.); }`); };
  for (const [m, o] of [[solid, {}], [glass, { snow: false }], [net, { snow: false }], [wire, { wet: false, snow: false, shadows: false }], [lens, { lights: false, shadows: false, wet: false, snow: false }]]) ctx.materials.register(m, o);
  return { solid, glass, mesh: net, wire, lens, uPx };
}
