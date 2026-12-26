import * as THREE from 'three';
import { GLASS } from './geo.js';
const INST = `
mat3 sfB(float a){ vec2 n=vec2(cos(a),sin(a)); return mat3(vec3(n.y,0.,-n.x),vec3(0.,1.,0.),vec3(n.x,0.,n.y)); }`;
/** Signs, plates, posts, boards, billboards: one instanced box. aA pos+dir, aB w,h,depth,style  aC uv rect, aD layer(-1 plain, <100 dynamic atlas, >=100 static sheet),rgb  aE emission, roughness, seed, close hour */
export function signMaterial(ctx, atlas, sheets, uHour) {
  const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 }); m.name = 'sf-signs';
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uSg: { value: atlas }, uSt: { value: sheets }, uNight: ctx.env.uniforms.uNight, uHour });
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
attribute vec4 aA,aB,aC,aD,aE; flat varying vec4 fD,fE; varying vec2 sUv; varying vec3 sP; flat varying vec4 fBx; ${INST}`)
      .replace('#include <beginnormal_vertex>', `mat3 sB=sfB(aA.w); vec3 objectNormal=sB*normal;`)
      .replace('#include <begin_vertex>', `vec3 lp=position*aB.xyz; vec3 transformed=aA.xyz+sB*lp; fD=aD; fE=aE; sP=vec3(position.xy,abs(normal.z)); fBx=aB; float sx=normal.z<0.?.5-position.x:position.x+.5; sUv=vec2(mix(aC.x,aC.z,sx),mix(aC.w,aC.y,position.y));`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
precision highp sampler2DArray; uniform sampler2DArray uSg,uSt; uniform float uNight,uHour; flat varying vec4 fD,fE,fBx; varying vec2 sUv; varying vec3 sP; float sEm;`)
      .replace('#include <map_fragment>', `vec3 sc=fD.yzw; sEm=0.;
if(sP.z>.5&&fD.x>-.5){ if(fD.x>99.5){ vec4 t=texture(uSt,vec3(sUv,fD.x-100.)); if(t.a<.45) discard; sc=t.rgb; sEm=fE.x; } else { vec4 t=texture(uSg,vec3(sUv,fD.x)); sc=t.rgb; sEm=t.a*fE.x; } }
diffuseColor.rgb=sc;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=fE.y;')
      .replace('#include <emissivemap_fragment>', `{ float on=uHour<fE.w||uHour+24.<fE.w?1.:.35; float k=uNight*on; totalEmissiveRadiance+=sc*sEm*k*(fBx.w>9.?1.:2.2);
if(fBx.w>1.5&&fBx.w<3.5&&fE.x>0.&&sP.z>.5) totalEmissiveRadiance+=sc*vec3(1.,.8,.58)*uNight*on*.55*smoothstep(-.4,1.,sP.y)*(.75+.25*cos(sP.x*18.)); }`);
  };
  return ctx.materials.register(m, { snow: 0.1 });
}
/** Near trim: vertex colour + material id in colour.a */
export function trimMaterial(ctx) {
  const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, side: THREE.DoubleSide }); m.name = 'sf-trim';
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nattribute vec4 aCol; varying vec4 tC; varying vec2 tU;`).replace('#include <begin_vertex>', `#include <begin_vertex>\n tC=aCol; tU=uv;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying vec4 tC; varying vec2 tU; float tR,tM; float th(vec2 p){ p=fract(p*vec2(.1031,.1030)); p+=dot(p,p.yx+33.33); return fract((p.x+p.y)*p.x); } float tn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(th(i),th(i+vec2(1,0)),f.x),mix(th(i+vec2(0,1)),th(i+vec2(1,1)),f.x),f.y); }`)
      .replace('#include <map_fragment>', `int id=int(floor(tC.a*255.+.5)); vec3 c=tC.rgb; vec2 u=tU; float g=tn(u*3.1)*.6+tn(u*11.)*.4; float fw=length(fwidth(u)); tR=.45; tM=0.;
if(id==1){ float w=tn(vec2(u.x*42.,u.y*3.)); c*=.9+.2*w; tR=.5; } else if(id==2){ vec2 q=u/vec2(.215,.075); q.x+=.5*mod(floor(q.y),2.); vec2 f=abs(fract(q)-.5); float mo=smoothstep(.47,.44,f.x)*smoothstep(.44,.37,f.y); mo=mix(mo,.85,smoothstep(.02,.07,fw)); c=mix(vec3(.34,.32,.29),c*(.72+.5*th(floor(q))),mo); tR=.9; }
else if(id==3){ c*=.86+.28*g; tR=.6; } else if(id==4){ vec2 q=u/.1; vec2 f=abs(fract(q)-.5); float mo=smoothstep(.49,.46,max(f.x,f.y)); mo=mix(mo,.92,smoothstep(.02,.06,fw)); c=mix(c*.45,c*(.94+.12*th(floor(q))),mo); tR=mix(.8,.18,mo); }
else if(id==5){ c=mix(c,vec3(.82,.79,.71),step(.5,fract(u.x/.36))); c*=.85+.2*g; tR=.95; } else if(id==6){ c*=.85+.2*g; tR=.95; } else if(id==7){ tR=.38; tM=.35; } else c*=.93+.1*g;
c*=mix(.62,1.,smoothstep(-.05,.35,u.y+.12*g)); diffuseColor.rgb=c;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=tR;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor=tM;');
  };
  return ctx.materials.register(m, { snow: .5 });
}
/** The whole glazed front of a unit on one quad: glass with traced recess and shop interior. wA pos+dir, wB W,top,fb,stall  wC x0,x1,doorX,doorW  wD recess,transom,panes,depth  wE interior,seed,open,close  wF paint,base (packed rgb),flags,light */
export function windowMaterial(ctx, sheets, U) {
  const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 }); m.name = 'sf-windows';
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uSt: { value: sheets }, uNight: ctx.env.uniforms.uNight, uHour: U.uHour, uIn: U.uIn, uCut: U.uCut, uHasIn: U.uHasIn });
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
attribute vec4 wA,wB,wC,wD,wE,wF; flat varying vec4 vB,vC,vD,vE,vF; varying vec3 vL; flat varying vec3 vE0; ${INST}`)
      .replace('#include <beginnormal_vertex>', `mat3 sB=sfB(wA.w); vec3 objectNormal=sB*vec3(0.,0.,1.);`)
      .replace('#include <begin_vertex>', `vL=vec3(position.x*wB.x,mix(-.6,wB.y,position.y),${GLASS.toFixed(3)}); vec3 transformed=wA.xyz+sB*vL; vB=wB; vC=wC; vD=wD; vE=wE; vF=wF; vE0=transpose(sB)*(cameraPosition-(modelMatrix*vec4(wA.xyz,1.)).xyz);`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
precision highp sampler2DArray; uniform sampler2DArray uSt,uIn,uCut; uniform float uNight,uHour,uHasIn; flat varying vec4 vB,vC,vD,vE,vF; varying vec3 vL; flat varying vec3 vE0; float wR,wM; vec3 wE;
float sh(vec2 p){ p=fract(p*vec2(.1031,.1030)); p+=dot(p,p.yx+33.33); return fract((p.x+p.y)*p.x); }
vec3 unp(float f){ vec3 c=vec3(floor(f/65536.),floor(mod(f,65536.)/256.),mod(f,256.))/255.; return pow(c,vec3(2.2)); }
float bar(float d,float w,float f){ return 1.-smoothstep(w-f,w+f,abs(d)); }
vec3 room(vec3 o,vec3 d,float dist){                       // o on the glass, d into the shop (z<0): radiance of the interior
  float W=max(vB.x,3.2)*.5, H=max(vB.z,2.8)+.25, D=vD.w, sd=fract(vE.y*7.13); float mir=sd<.5?1.:-1.; vec3 id=1./(d+vec3(1e-5));
  float tx=((d.x>0.?W:-W)-o.x)*id.x, ty=((d.y>0.?H:0.)-o.y)*id.y, tz=(-D-o.z)*id.z, t=min(tx,min(ty,tz)); vec3 p=o+d*t; vec3 c; float L=vE.x;
  vec2 q=vec2((p.x*mir/W+1.)*.5,p.y/H); float zz=clamp(-p.z/D,0.,1.);
  if(uHasIn>.5){ vec2 a,b,uv; if(t==tz){ a=vec2(0.,0.); b=vec2(.5,.5625); uv=vec2(q.x,1.-q.y); } else if(t==tx){ bool lf=p.x*mir<0.; a=lf?vec2(.5,0.):vec2(.5,.5); b=vec2(.5,.5); uv=vec2(lf?1.-zz:zz,1.-q.y); if(lf) uv.x=1.-zz; } else if(d.y<0.){ a=vec2(0.,.5625); b=vec2(.25,.4375); uv=vec2(q.x,zz); } else { a=vec2(.25,.5625); b=vec2(.25,.4375); uv=vec2(q.x,zz); }
    uv=clamp(uv,.006,.994); c=textureLod(uIn,vec3(a+uv*b,L),clamp(log2(dist*.09),0.,5.)).rgb; c*=c*1.0;
    vec2 e=vec2(.001,0.); float t2=(-D*.42-o.z)*id.z; if(t2<t&&t2>0.){ vec3 r=o+d*t2; vec2 v=vec2((r.x*mir/W+1.)*.5,1.-r.y/2.4); if(v.y>0.){ vec4 k=textureLod(uCut,vec3(v.x,.625+v.y*.375,L),clamp(log2(dist*.12),0.,4.)); c=mix(c,k.rgb*k.rgb/max(k.a*k.a,.04),smoothstep(.3,.7,k.a)); } }
    float t1=(-.55-o.z)*id.z; if(t1<t&&t1>0.&&abs(o.x+d.x*t1-vC.z)>vC.w*.5+.1){ vec3 r=o+d*t1; vec2 v=vec2((r.x*mir/W+1.)*.5,1.-r.y/2.4); if(v.y>0.){ vec4 k=textureLod(uCut,vec3(v.x,v.y*.625,L),clamp(log2(dist*.1),0.,4.)); c=mix(c,k.rgb*k.rgb/max(k.a*k.a,.04)*1.1,smoothstep(.3,.7,k.a)); } }
  } else { vec3 w0=mix(vec3(.62,.5,.36),vec3(.7,.72,.72),sh(vec2(L,3.))); if(t==ty) c=d.y<0.?vec3(.22,.16,.11):vec3(.75)+3.*step(.86,fract(p.x*.8))*step(.5,fract(p.z*.6)); else { float s0=t==tz?p.x:p.z; float rw=floor(p.y*2.8),gy=fract(p.y*2.8),gx=s0*(7.+4.*sh(vec2(rw,vE.y))),ru=floor(gx/4.+sh(vec2(rw,1.))),h=sh(vec2(ru,rw+vE.y)),sf=step(.08,gy)*step(p.y,2.1)*step(p.y,2.1);
 if(L==3.||L==6.||L==8.){ vec3 pc=mix(vec3(.05+.4*sh(vec2(ru,rw+7.))),vec3(sh(vec2(ru,rw+3.)),sh(vec2(ru,rw+4.)),sh(vec2(ru,rw+5.)))*.4,h>.86?1.:.28); float on=step(.1,fract(gx))*step(gy,.5+.42*h)*step(.12,sh(vec2(floor(gx),rw))); c=mix(w0,mix(vec3(.09,.08,.07),pc,on),sf); } else { vec2 aq=abs(vec2(fract(s0*.45)-.5,(p.y-1.6)*.45)); c=mix(w0*.75,vec3(.12+.3*h,.14,.16),step(max(aq.x,aq.y),.17)); } c*=.5+.5*p.y/H; } c*=.55; }
  return c*mix(1.12,.8,zz);
}
vec3 inside(vec3 o,vec3 d,float dist){ float op=(uHour>vE.z&&uHour<vE.w)||(uHour+24.<vE.w)?1.:0.; float vac=step(2.,mod(vF.z,4.)); float lamp=op>.5?1.:.10+.35*step(.72,sh(vec2(vE.y,4.))); lamp*=1.-vac*.93; float day=1.-uNight; float k=day*(.05+.17*vF.w*lamp)+uNight*lamp*(.35+.75*vF.w); return room(o,d,dist)*k*2.0; }`)
      .replace('#include <map_fragment>', `
vec2 p=vL.xy; vec3 rd=normalize(vL-vE0); rd.z=min(rd.z,-.02); float dist=length(vL-vE0); vec2 f2=max(fwidth(p),vec2(1e-4)); float fx=f2.x*.75,fy=f2.y*.75; vec3 paint=unp(vF.x),base=unp(vF.y); int fl=int(vF.z+.5); bool shut=(fl&1)!=0,vac=(fl&2)!=0; int front=(fl>>4)&7;
float op=(uHour>vE.z&&uHour<vE.w)||(uHour+24.<vE.w)?1.:0.; vec3 col=paint; wR=.5; wM=0.; wE=vec3(0.); vec3 frame=front==1?paint:front==3?vec3(.02):front==2?vec3(.36,.37,.38):paint; float glass=0.; vec3 go=vL,gd=rd; float gt=1.;
bool side=p.x<vC.x-.02||p.x>vC.y+.02; bool dr=abs(p.x-vC.z)<vC.w*.5&&p.y>0.;
if(p.y>vB.z){ col=paint; }
else if(side){ col=(front==2||front==0)?base:paint; float sx=p.x<0.?p.x-(-vB.x*.5+(vC.x+vB.x*.5)*.5+.06):p.x-(vB.x*.5-(vB.x*.5-vC.y)*.5-.06); if((vB.x*.5-max(abs(vC.x),abs(vC.y))>.0)&&abs(p.x)>0.){ float w=p.x<vC.x?vC.x+vB.x*.5:vB.x*.5-vC.y; if(w>.9){ float fr=bar(sx,.5,fx)*step(p.y,2.62); vec3 dc=pow(vec3(sh(vec2(vE.y,8.)),sh(vec2(vE.y,9.)),sh(vec2(vE.y,10.))),vec3(2.))*.35+.02; float leaf=bar(sx,.43,fx)*step(p.y,2.06)*step(.02,p.y); col=mix(col,vec3(.55,.54,.5)*.6,fr); col=mix(col,dc,leaf); float gl=bar(sx,.26,fx)*bar(p.y-1.45,.42,fy)+bar(sx,.4,fx)*bar(p.y-2.33,.17,fy); if(gl>.5){ col=vec3(.015); wR=.08; wE=vec3(1.,.72,.42)*.22*uNight*step(.4,sh(vec2(vE.y,12.))); } col*=.75; } } }
else if(shut&&op<.5){ float y=p.y*13.; float r=sin(y*6.2832); r*=1.-smoothstep(.25,.6,fy*13.); col=vec3(.34,.35,.35)*(.8+.2*r)*(p.y<.12?.6:1.); wR=.55; wM=.3; vec2 gu=vec2((p.x-vC.x)/(vC.y-vC.x),1.-p.y/vB.z); if(sh(vec2(vE.y,20.))<.6&&p.y>.15&&p.y<vB.z-.3){ float k=floor(sh(vec2(vE.y,21.))*24.); vec4 g=texture(uSt,vec3((vec2(mod(k,2.),floor(mod(k,8.)/2.))+gu*.98+.01)*vec2(.5,.25),2.+floor(k/8.))); col=mix(col,g.rgb*(.8+.2*r),smoothstep(.4,.6,g.a)*.92); } }
else { bool inRec=dr&&vD.x>.2; float th=vD.y>0.?vD.y:vB.z; float fm=0.;
  if(inRec){ float hw=vC.w*.5,H=vB.z; vec3 o=vL; o.x-=vC.z; float sl=.0; float tx=((rd.x>0.?hw:-hw)-o.x)/(rd.x+sign(rd.x)*1e-5), ty=((rd.y>0.?H:0.)-o.y)/(rd.y+sign(rd.y)*1e-5), tz=(-vD.x)/rd.z, t=min(tx,min(ty,tz)); vec3 q=o+rd*t; float fz=max(fx,fy)*(1.+t*.2); float ao=1.;
    if(t==ty){ if(rd.y<0.){ vec2 h=q.xz*16.; vec2 c0=floor(h); col=mix(vec3(.5,.48,.43),vec3(.09),step(.78,sh(c0+vE.y)))*.55; wR=.4; ao=.55+.45*exp(q.z*2.); } else { col=vec3(.55); wE=vec3(1.,.84,.6)*(uNight*.9)*smoothstep(.12,.08,length(q.xz-vec2(0.,-vD.x*.5)))*3.; ao=.35; } }
    else if(t==tx){ float g=step(vB.w+.05,q.y)*step(q.y,H-.08)*smoothstep(0.,.05,vD.x+q.z)*step(q.z,.1); if(g>.5){ glass=1.; go=q+vec3(vC.z,0.,${GLASS.toFixed(3)}); gd=vec3(rd.xy,rd.z); gt=.6; col=vec3(.01); } else { col=q.y<vB.w+.05?(front==1?paint:base):frame; } ao=.4+.6*exp(q.z*1.6); }
    else { float lf=hw>.75?abs(abs(q.x)-hw*.5):abs(q.x), lw=hw>.75?hw*.5-.03:hw-.1; float dh=min(2.12,H-.1); float leaf=step(lf,lw)*step(q.y,dh); float gg=step(lf,lw-.1)*step(.28,q.y)*step(q.y,dh-.1); float tg=step(abs(q.x),hw-.1)*step(dh+.1,q.y)*step(q.y,H-.08); if(gg+tg>.5){ glass=1.; go=q+vec3(vC.z,0.,${GLASS.toFixed(3)}); gt=.75; col=vec3(.01); } else { col=frame*(leaf>.5?1.15:.9); if(leaf>.5&&abs(q.y-1.05)<.02&&lf<lw-.02){ col=vec3(.6); wM=.8; wR=.25; } } ao=.55; }
    col*=ao; }
  else { float w=vC.y-vC.x, pw=w/vD.z, px=p.x-vC.x; float mx=min(abs(fract(px/pw+.5)-.5)*pw,1e3); bool nd=vC.z<90.; if(nd&&abs(p.x-vC.z)<vC.w*.5+.2) mx=1e3; fm=max(bar(mx,.028,fx),max(bar(px,.05,fx),bar(w-px,.05,fx))); if(nd) fm=max(fm,max(bar(p.x-vC.z-vC.w*.5,.035,fx),bar(p.x-vC.z+vC.w*.5,.035,fx))); if(vD.y>0.) fm=max(fm,bar(p.y-vD.y,.035,fy)); fm=max(fm,bar(p.y-vB.z,.06,fy));
    if(front==3&&!dr) fm=max(fm,bar((fract((p.y-vB.w)/.62+.5)-.5)*.62,.014,fy));
    if(dr){ float lf=vC.w>1.5?abs(abs(p.x-vC.z)-vC.w*.25):abs(p.x-vC.z), lw=vC.w>1.5?vC.w*.25:vC.w*.5; fm=max(fm,max(1.-smoothstep(-fx,fx,lw-.09-lf),1.-smoothstep(-fy,fy,p.y-.24))); if(vD.y<=0.) fm=max(fm,bar(p.y-2.15,.05,fy)); if(abs(p.y-1.05)<.02&&lf<lw-.05){ fm=1.; frame=vec3(.6); wM=.8; } }
    else if(p.y<vB.w){ fm=1.; frame=front==1?paint:base; }
    if(fm<.98) glass=1.-fm; col=frame*fm; wR=mix(.05,.45,fm); }
  if(glass>0.&&dist>vB.x*45.){ float lit=vac?.05:(op>.5?1.:.2); wE+=glass*mix(vec3(1.,.72,.45),vec3(.85,.95,1.),fract(vE.y*3.7))*(uNight*lit*vF.w*.5+(1.-uNight)*.035); wR=.12; }
  else if(glass>0.){ vec3 it=inside(go,gd,dist); vec3 tint=vec3(.90,.95,.93)*gt; if(vac) { float n=sh(floor(p*vec2(1.1,.9))+vE.y); it=mix(it,vec3(.30,.22,.13)*(.25+.55*(1.-uNight))*(.8+.3*n),step(p.y,2.2)*step(.35,sh(vec2(vE.y,31.)))); }
    if(!inRec&&dist<60.){ float pw=(vC.y-vC.x)/vD.z; float ci=floor((p.x-vC.x)/pw); float h=sh(vec2(ci,vE.y)); vec2 c0=vec2(vC.x+(ci+.28+.44*sh(vec2(ci,vE.y+3.)))*pw,1.45+.25*h); float sz=.24; float idx=h<.16&&!vac?0.:h<.3&&!vac?1.:h<.62?3.+floor(sh(vec2(ci,vE.y+5.))*13.):-1.; if(vac&&mod(ci,2.)<.5){ idx=2.; sz=.42; } vec2 q=(p-c0)/sz*.5+.5; if(idx>=0.&&!dr&&all(greaterThan(q,vec2(0.)))&&all(lessThan(q,vec2(1.)))){ q.y=1.-q.y; vec4 k=texture(uSt,vec3((vec2(mod(idx,4.),floor(idx/4.))+q*.97+.015)*.25,1.)); if(idx<.5){ it+=k.rgb*k.a*smoothstep(.12,.4,max(k.r,k.b))*op*2.6; } else { it=mix(it,vec3(0.),k.a); col=mix(col,k.rgb*.8,smoothstep(.4,.6,k.a)); wR=mix(wR,.5,k.a); wE+=k.rgb*k.a*.12*uNight; } } }
    { float ry=gd.y/max(-gd.z,.05),rx=(gd.x/max(-gd.z,.05)+go.x*.04+vE.y)*3.; float sk=smoothstep(-.06,.06,ry-.45-.5*sh(vec2(floor(rx),2.))); float win=step(.35,fract(ry*9.))*step(.3,fract(rx*4.)); vec3 rf=mix(mix(vec3(.30,.27,.24),vec3(.10,.12,.14),win)*step(-.05,ry)+vec3(.16)*step(ry,-.05),vec3(.55,.75,1.),sk); float fr=.09+.8*pow(1.-clamp(-gd.z,0.,1.),4.); wE+=rf*fr*(1.-uNight)*glass; it*=1.-fr*.6; }
    wE+=it*tint*glass; } }
col*=mix(.7,1.,smoothstep(-.05,.3,p.y)); diffuseColor.rgb=col;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=wR;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor=wM;')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=wE;');
  };
  return ctx.materials.register(m, { snow: false, wet: .3 });
}
