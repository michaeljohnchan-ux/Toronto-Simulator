// Shaders of the rooms. Everything in a room is one draw call: patterns and lamps are worked out per pixel, so an interior needs no light, shadow map or texture of its own.
import * as THREE from 'three';
export const NL = 10, NH = 10;
/* vertex data: position (room-local), normal, uv (metres, or atlas), aC colour (sRGB), aX = pattern id, gloss, emission, mover (0 fixed, 1-2 door leaf, 10+ somebody who breathes) */
const MOVE = /* glsl */`
uniform vec4 uDoor[2]; uniform float uT;
void mover(float w,inout vec3 p,inout vec3 n){ int k=int(w+.5);
  if(k==1||k==2){ vec4 d=k==1?uDoor[0]:uDoor[1]; float c=cos(d.z),s=sin(d.z); vec2 q=p.xz-d.xy; p.xz=d.xy+vec2(q.x*c+q.y*s,-q.x*s+q.y*c); p.x+=d.w; n.xz=vec2(n.x*c+n.z*s,-n.x*s+n.z*c); }
  else if(k>=10){ float a=float(k)*2.4,h=max(p.y-.3,0.); p.x+=sin(uT*.62+a)*.009*h*h; p.z+=cos(uT*.47+a*1.7)*.007*h*h; p.y+=sin(uT*1.6+a)*.0022*h; } }`;
export function roomMaterial(ctx, atlas) {
  const m = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }); m.name = 'shop-room';
  const u = m.userData.u = { uAt: { value: atlas }, uDoor: { value: [new THREE.Vector4(), new THREE.Vector4()] }, uT: { value: 0 }, uLP: { value: Array.from({ length: NL }, () => new THREE.Vector4()) }, uLC: { value: Array.from({ length: NL }, () => new THREE.Vector4()) }, uLn: { value: 0 }, uAmb: { value: new THREE.Vector3() }, uRoom: { value: new THREE.Vector4(3, 10, 3.5, 0) }, uWin: { value: new THREE.Vector4(-2, 2, .4, 3.3) }, uDay: { value: new THREE.Vector3() }, uLv: { value: 1 } };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nattribute vec4 aC,aX; varying vec4 rC; flat varying vec4 rX; varying vec3 rP,rN; varying vec2 rU; flat varying vec3 rE; ${MOVE}`)
      .replace('#include <begin_vertex>', `vec3 transformed=position,rn=normal; mover(aX.w*255.,transformed,rn); rC=vec4(pow(aC.rgb,vec3(2.2)),aC.a); rX=aX*255.; rP=transformed; rN=rn; rU=uv; rE=(inverse(modelMatrix)*vec4(cameraPosition,1.)).xyz;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
uniform sampler2D uAt; uniform vec4 uLP[${NL}],uLC[${NL}],uRoom,uWin; uniform int uLn; uniform vec3 uAmb,uDay; uniform float uLv; varying vec4 rC; flat varying vec4 rX; varying vec3 rP,rN; varying vec2 rU; flat varying vec3 rE;
float rh(vec2 p){ p=fract(p*vec2(.1031,.1030)); p+=dot(p,p.yx+33.33); return fract((p.x+p.y)*p.x); }
float rn2(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(rh(i),rh(i+vec2(1,0)),f.x),mix(rh(i+vec2(0,1)),rh(i+vec2(1,1)),f.x),f.y); }
float grid(vec2 q,float w,float a){ vec2 f=abs(fract(q)-.5); vec2 e=smoothstep(vec2(.5-w-a),vec2(.5-w+a),f); return max(e.x,e.y); }`)
      .replace('#include <map_fragment>', `
int id=int(rX.x+.5); float gl=rX.y/255.,em=rX.z/255.; vec3 c=mix(vec3(dot(rC.rgb,vec3(.3,.6,.1))),rC.rgb,id==2||id==3?.68:.84),N=normalize(rN); vec3 V=normalize(rE-rP); if(dot(N,V)<0.) N=-N; vec2 u=rU; float fw=max(length(fwidth(u)),1e-5),fade=1.-smoothstep(.25,1.1,fw*8.);
if(id==0){ vec4 t=texture2D(uAt,u); if(t.a<.45) discard; c*=t.rgb; }
else if(id==1){ c*=.96+.06*rn2(u*2.3)*fade; }
else if(id==2){ float r=floor(u.x/.13),o=rh(vec2(r,3.))*2.1; vec2 q=vec2(r,floor((u.y+o)/2.1)); float w=rn2(vec2(u.x*60.,u.y*2.6)+q*7.); float l=max(smoothstep(.5-.02-fw*4.,.5,abs(fract(u.x/.13)-.5)),smoothstep(.4985-fw*.5,.5,abs(fract((u.y+o)/2.1)-.5))); c*=mix(1.,(.74+.42*rh(q))*(.86+.24*w),mix(.35,1.,fade)); c*=1.-.6*l*fade; gl*=.7+.5*w; }
else if(id==3){ float w=rn2(vec2(u.x*3.+rn2(u*vec2(2.,9.))*1.2,u.y*48.)),k=rn2(vec2(u.x*1.1,u.y*7.)); c*=mix(1.,.72+.34*w+.22*k,.5+.5*fade); }
else if(id==4){ vec2 q=u/.305; float k=mod(floor(q.x)+floor(q.y),2.); c=mix(c,vec3(.83,.81,.76),k*.93); c*=.93+.1*rh(floor(q)); c*=1.-.45*grid(q,.004,fw*2.)*fade; }
else if(id==5){ vec2 q=u/vec2(.215,.075); q.x+=.5*mod(floor(q.y),2.); float mo=grid(q,.045,fw*4.); mo=mix(.18,mo,fade); c=mix(c*(.62+.62*rh(floor(q)))*(.85+.25*rn2(u*40.)),vec3(.36,.33,.29),mo); }
else if(id==6){ vec2 q=u/vec2(.152,.076); q.x+=.5*mod(floor(q.y),2.); float mo=mix(.06,grid(q,.022,fw*5.),fade); c=mix(c*(.95+.08*rh(floor(q))),c*.42,mo); gl*=1.-.8*mo; N=normalize(N+(vec3(rh(floor(q)),rh(floor(q)+7.),rh(floor(q)+3.))-.5)*.05*fade); }
else if(id==7){ vec2 q=u/vec2(.027,.0234); q.x+=.5*mod(floor(q.y),2.); float d=length((fract(q)-.5)*vec2(1.,.87)); float mo=mix(.18,smoothstep(.4,.47,d),fade); float bl=step(.93,rh(floor(q/vec2(1.))))*0.; c=mix(c*(.93+.1*rh(floor(q))),c*.45,mo)*(1.-bl); gl*=1.-.7*mo; }
else if(id==8){ float n=rn2(u*1.1)*.5+rn2(u*4.7)*.3+rn2(u*19.)*.2; c*=.76+.42*n; gl*=.6+.8*rn2(u*.8); }
else if(id==9){ vec2 q=u/.61; float t=grid(q,.02,fw*1.2); c*=.94+.08*rh(floor(q))-.12*step(.8,rn2(u*70.))*fade; c=mix(c,vec3(.72),t*.6); }
else if(id==10){ vec2 q=fract(u/.305)-.5; float r=length(q),b=max(abs(q.x),abs(q.y)); vec2 g=normalize(q+1e-4)*(cos(r*40.)*.35*step(r,.33))+vec2(sign(q.x)*step(abs(q.y),abs(q.x)),sign(q.y)*step(abs(q.x),abs(q.y)))*smoothstep(.4,.44,b)*.7*(1.-smoothstep(.46,.49,b)); N=normalize(N+(abs(N.y)>.5?vec3(g.x,0.,g.y):vec3(g.x,g.y,0.))*.55*fade); c*=1.-.25*smoothstep(.485,.5,b)*fade; }
else if(id==11){ float f=abs(fract(u.x/.09)-.5); float l=smoothstep(.42,.49,f); c*=1.-.42*l*fade; }
else if(id==12){ c*=.84+.2*rn2(u*vec2(160.,90.))*fade+.08*rn2(u*9.); }
else if(id==13){ c*=.86+.2*rn2(vec2(u.x*3.,u.y*170.))*fade; }
else if(id==14){ float f=fract(u.y/.1),l=smoothstep(.0,.04,f)*(1.-smoothstep(.16,.2,f)); c*=1.-.6*l*fade; }
else if(id==15){ c*=.8+.32*rn2(u*85.)*fade+.1*rn2(u*3.); }
else if(id==16){ vec2 q=u/.61; c*=.94+.07*rh(floor(q))+.05*rn2(u*30.)*fade; c*=1.-.13*grid(q,.003,fw)*fade; }
else if(id==17){ float n=rn2(rP.xz*70.+rP.y*40.); c*=.72+.4*n; c=mix(c,c*c*.6,smoothstep(.4,-.6,rN.y)*.5); }
else if(id==18){ float h=step(.78,rn2(rP.xz*55.+rP.yy*61.)); c*=.93+.1*rn2(rP.xy*24.); c*=1.-.35*h*gl*4.*fade; }
else if(id==19){ float v=abs(rn2(u*2.6+rn2(u*5.)*1.6)-.5); c*=.97-.32*smoothstep(.06,.0,v)*(.4+.6*rn2(u*4.)); }
else if(id==20){ c*=.86+.2*rn2(u*55.)*fade+.12*rn2(u*5.); }
else if(id==21){ vec2 q=fract(u/.0254)-.5; c*=1.-.7*smoothstep(.13,.09,length(q))*fade*step(fw,.012); }
else if(id==22){ c*=.7+.6*rn2(u*24.); }
// light: the lamps, daylight through the shop window, bounce; corners stay darker
vec3 q=rP; float ew=min(uRoom.x-abs(q.x),uRoom.y+q.z),ao=mix(.62,1.,smoothstep(0.,.55,ew+.12))*mix(.66,1.,smoothstep(0.,.45,q.y+.06))*mix(.8,1.,smoothstep(0.,.4,uRoom.z-q.y+.05)); if(q.z>.02) ao=1.;
vec3 E=uAmb*(.72+.28*N.y*sign(uRoom.z*.6-q.y)+.0),S=vec3(0.),R=reflect(-V,N); float ex=exp2(2.+gl*8.),fr=.04+.96*pow(1.-max(dot(N,V),0.),5.)*(.25+.75*gl);
for(int i=0;i<${NL};i++){ if(i>=uLn) break; vec3 d=uLP[i].xyz-q; float r2=dot(d,d); vec3 l=d*inversesqrt(r2+1e-5); float a=1./(1.+r2*.3); E+=uLC[i].rgb*a*max(dot(N,l)*.72+.28,0.); S+=uLC[i].rgb*a*pow(max(dot(R,l),0.),ex)*(ex*.035); }
E*=uLv; S*=uLv; vec3 wc=vec3(clamp(q.x,uWin.x,uWin.y),clamp(q.y,uWin.z,uWin.w),.2)-q; float wd=dot(wc,wc); vec3 wl=wc/sqrt(wd+1e-4); float wa=(uWin.y-uWin.x)*(uWin.w-uWin.z); vec3 Dl=uDay*max(dot(N,wl)*.8+.2,0.)*wa/(wa+3.2*wd+1.)*step(q.z,.19);
if(q.z>-.02&&N.z>.3) Dl+=uDay*.9; E+=Dl;
vec3 col=c*E*ao; if(gl>.01){ if(R.z>.01){ float t=(.17-q.z)/R.z; vec2 h=q.xy+R.xy*t; float sf=.05+t*.12*(1.-gl); float in_=smoothstep(uWin.x-sf,uWin.x+sf,h.x)*(1.-smoothstep(uWin.y-sf,uWin.y+sf,h.x))*smoothstep(uWin.z-sf,uWin.z+sf,h.y)*(1.-smoothstep(uWin.w-sf,uWin.w+sf,h.y)); S+=uDay*in_*step(q.z,.1); } S+=uAmb*uLv*.35*step(0.,R.y); col+=S*fr*gl*ao*(id==13?c*12.:vec3(1.)); }
col+=c*em*(uLv*.9+.35)*1.6;
diffuseColor=vec4(col,1.);`).replace('#include <opaque_fragment>', '#include <opaque_fragment>\ngl_FragColor.a=.35+.65*em;');
  };
  return ctx.materials.register(m, { lights: false, shadows: false, wet: false, snow: false });
}
/** clear panes: what they mirror and a little dust */
export function glassMaterial(ctx, room) {
  const m = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide }); m.name = 'shop-glass'; const u = room.userData.u, e = ctx.env.uniforms;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uDoor: u.uDoor, uT: u.uT, uSky: e.uSkyColor, uHor: e.uHorizonColor, uNight: e.uNight, uDay: u.uDay, uAmb: u.uAmb });
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nattribute vec4 aC; attribute vec4 aN; varying vec4 gC; varying vec3 gP,gN; flat varying vec3 gE; ${MOVE}`).replace('#include <begin_vertex>', 'vec3 transformed=position,rn=aN.xyz; mover(aN.w*127.,transformed,rn); gC=aC; gP=transformed; gN=rn; gE=(inverse(modelMatrix)*vec4(cameraPosition,1.)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nuniform vec3 uSky,uHor,uDay,uAmb; uniform float uNight; varying vec4 gC; varying vec3 gP,gN; flat varying vec3 gE;
float gh(vec2 p){ p=fract(p*vec2(.1031,.1030)); p+=dot(p,p.yx+33.33); return fract((p.x+p.y)*p.x); } float gn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(gh(i),gh(i+vec2(1,0)),f.x),mix(gh(i+vec2(0,1)),gh(i+vec2(1,1)),f.x),f.y); }`)
      .replace('#include <map_fragment>', `vec3 V=normalize(gE-gP),N=normalize(gN); if(dot(N,V)<0.) N=-N; vec3 R=reflect(-V,N); float f=.05+.95*pow(1.-max(dot(N,V),0.),5.); bool out_=gE.z>.17&&gP.z>.05; float b=smoothstep(-.02,.06,R.y-.35-.22*gn(vec2(atan(R.x,R.z)*5.,2.))); vec3 r=out_?uDay*mix(vec3(.24,.23,.22),vec3(.95,1.05,1.2),b)+vec3(.012,.01,.008)*uNight:uAmb*.22; f=min(1.,f*1.7); vec3 t=pow(gC.rgb,vec3(2.2))*(out_?uDay*.4+.01:uAmb*.15); float a=gC.a*(.55+.45*gn(gP.xy*3.)); diffuseColor=vec4(mix(t*a,r,f)/max(a+f-a*f,1e-3),a+f-a*f);`)
      .replace('#include <opaque_fragment>', 'gl_FragColor=vec4(diffuseColor.rgb,diffuseColor.a);');
  };
  return ctx.materials.register(m, { lights: false, shadows: false, wet: false, snow: false });
}
/** Openings in walls that other modules drew: while a shop is open to you, meshes around it use a copy of their material that skips what is inside these boxes. No shop near: nothing is different. */
export const holes = { uHo: { value: Array.from({ length: NH * 2 }, () => new THREE.Vector4()) }, uHn: { value: 0 } };
const variants = new WeakMap();
export function holed(ctx, mat) {
  let v = variants.get(mat); if (v !== undefined) return v; if (mat.isShaderMaterial || Array.isArray(mat)) { variants.set(mat, null); return null; }
  const ud = mat.userData; mat.userData = {}; v = mat.clone(); mat.userData = ud; /* not through JSON */ v.name = mat.name; v.userData = mat.userData; v.defines = mat.defines; v.onBeforeCompile = (s, r) => {
    mat.onBeforeCompile(s, r); Object.assign(s.uniforms, holes); if (!s.vertexShader.includes('#include <project_vertex>') || !s.fragmentShader.includes('#include <clipping_planes_fragment>')) return;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vHo;').replace('#include <project_vertex>', `#include <project_vertex>
{ vec4 hp=vec4(transformed,1.);
#ifdef USE_INSTANCING
hp=instanceMatrix*hp;
#endif
vHo=(modelMatrix*hp).xyz; }`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vHo; uniform vec4 uHo[${NH * 2}]; uniform int uHn;`).replace('#include <clipping_planes_fragment>', `for(int i=0;i<${NH};i++){ if(i>=uHn) break; vec4 A=uHo[i*2],B=uHo[i*2+1]; vec3 d=vHo-A.xyz; vec2 q=vec2(d.x*B.w-d.z*A.w,d.x*A.w+d.z*B.w); if(abs(q.x)<B.x&&abs(d.y)<B.y&&abs(q.y)<B.z) discard; }\n#include <clipping_planes_fragment>`);
  };
  v.customProgramCacheKey = () => mat.customProgramCacheKey() + '|hole'; ctx.materials.all.add(v); variants.set(mat, v); return v;
}
/** sign board of a front this module draws: lettering from the atlas, lit by the street */
export function signMaterial(ctx, atlas) { const m = new THREE.MeshStandardMaterial({ map: atlas, emissiveMap: atlas, emissive: 0xffffff, emissiveIntensity: 0, roughness: .5 }); m.name = 'shop-sign'; return ctx.materials.register(m); }
