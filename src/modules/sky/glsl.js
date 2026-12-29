// GLSL shared by the sky, clouds, environment capture and (through services.sky) every lit material.
import { EDGE_GLSL } from '../../core/edge.js';

/** PUBLIC, sampler-free. Needs sky.uniforms. Haze + ground fog + elevated lake-fog layer, integrated analytically along the view ray. */
export const FOG = EDGE_GLSL + /* glsl */`
#ifndef SKY_FOG_GLSL
#define SKY_FOG_GLSL
uniform vec3 uFogCol0,uFogCol1,uFogCol2,uFogCol3,uFogSun,uFogBeta; uniform vec4 uFogA,uFogLayer; // A: 1/H haze, k ground fog, 1/H ground fog, night glow share; Layer: k, centre y, half width, -
// in-scattered radiance looking along dir (any elevation): horizon colour with a warm lobe around the sun azimuth
vec3 skyFogColor(vec3 dir){ vec2 h=dir.xz/max(length(dir.xz),1e-4); float c=.5+.5*dot(h,uFogSun.xz); float c4=c*c; c4*=c4; float c16=c4*c4; c16*=c16; return max(uFogCol0+uFogCol1*c+uFogCol2*c4+uFogCol3*c16,vec3(0.)); }
float skyExpTau(float k,float iH,float y0,float y1,float d){ y0=max(y0,-20.); y1=max(y1,-20.); float dy=(y1-y0)*iH; float e0=exp(-y0*iH); return k*d*e0*(abs(dy)<1e-3?1.-.5*dy:(1.-exp(-dy))/dy); }
float skyErf(float x){ float a=abs(x),t=1.+a*(.278393+a*(.230389+a*(.000972+a*.078108))); t*=t; t*=t; return sign(x)*(1.-1./t); }
float skyFogTau(float y0,float y1,float d){ // grey fog only (no haze)
  float t=skyExpTau(uFogA.y,uFogA.z,y0,y1,d);
  if(uFogLayer.x>1e-6){ float a=(y0-uFogLayer.y)/uFogLayer.z,b=(y1-uFogLayer.y)/uFogLayer.z; t+=uFogLayer.x*d*(abs(b-a)<.02?exp(-a*a):.886227*(skyErf(b)-skyErf(a))/(b-a)); }
  return t; }
vec3 skyHaze(vec3 cam,vec3 wpos,float d,float more){ return exp(-uFogBeta*skyExpTau(1.,uFogA.x,cam.y,wpos.y,d)-skyFogTau(cam.y,wpos.y,d)-more); }
// haze, the bank of mist at the edge of the map (core/edge.js) and the mist around the camera when it stands in that bank
vec3 skyFogTransmittance(vec3 cam,vec3 wpos){ float d=distance(cam,wpos); return skyHaze(cam,wpos,d,uMist.x*min(d,300.)+uMist.y)*edgeClear(wpos,d); }
// mist is whiter than haze under an open sky (uMist.w), and the same murk as everything else under a closed one; a bank far away is seen through the haze in front of it
vec3 mistColor(vec3 fog){ return mix(fog,mix(vec3(1.),vec3(.95,.99,1.13),uMist.w)*dot(fog,vec3(.2126,.7152,.0722)),.3+.42*uMist.w)*(1.03+.07*uMist.w); }
vec3 skyApplyFog(vec3 col,vec3 wpos,vec3 cam){ float d=distance(cam,wpos),e=edgeClear(wpos,d),k=uMist.x*min(d,300.)+uMist.y; vec3 T=skyHaze(cam,wpos,d,0.),F=skyFogColor(wpos-cam); col=col*T+F*(1.-T);
  if(e<1.||k>0.){ vec3 M=mistColor(F); col=mix(M,mix(F+(M-F)*T,col,e),exp(-k)); } return col; }
#endif
`;

/** PUBLIC, one sampler. 1 = full sun, 0 = in the shade of a cloud. Multiply the DirectionalLight term with it. */
export const CLOUD_SHADOW = /* glsl */`
#ifndef SKY_CLOUDSHADOW_GLSL
#define SKY_CLOUDSHADOW_GLSL
uniform sampler2D uCloudShadow; uniform vec4 uCloudShadowRect,uCloudShadowDir; // rect: x0,z0,1/size,strength; dir: sun xz/y
float skyCloudShadow(vec3 w){ if(uCloudShadowRect.w<.01) return 1.; vec2 q=(w.xz-uCloudShadowDir.xy*w.y-uCloudShadowRect.xy)*uCloudShadowRect.z; vec2 e=min(q,1.-q); float s=textureLod(uCloudShadow,q,0.).r; return 1.-(1.-s)*uCloudShadowRect.w*smoothstep(0.,.06,min(e.x,e.y)); }
#endif
`;

// ---- private ----
export const VERT = /* glsl */`void main(){ gl_Position=vec4(position.xy,0.,1.); }`;

/** Earth atmosphere, km. Hillaire 2020 style LUTs. */
export const ATMOS = /* glsl */`
#define PI 3.14159265359
const float Rg=6360.,Rt=6460.; const vec3 RAY=vec3(5.802e-3,13.558e-3,33.1e-3),OZO=vec3(.650e-3,1.881e-3,.085e-3);
uniform vec2 uMie; // scattering, extinction per km at h=0
const float HR=8.,HM=1.25;
void medium(float h,out vec3 sR,out float sM,out vec3 ext){ float dR=exp(-h/HR),dM=exp(-h/HM),dO=max(0.,1.-abs(h-25.)/15.); sR=RAY*dR; sM=uMie.x*dM; ext=sR+uMie.y*dM+OZO*dO; }
float raySphere(float r,float mu,float R){ float d=r*r*(mu*mu-1.)+R*R; return d<0.?-1.:-r*mu+sqrt(d); }          // far root
float rayGround(float r,float mu){ float d=r*r*(mu*mu-1.)+Rg*Rg; if(d<0.||mu>=0.) return -1.; return -r*mu-sqrt(d); } // near root
vec2 transUV(float r,float mu){ float H=sqrt(Rt*Rt-Rg*Rg),rho=sqrt(max(0.,r*r-Rg*Rg)),d=max(0.,-r*mu+sqrt(max(0.,r*r*(mu*mu-1.)+Rt*Rt))),a=Rt-r,b=rho+H; return vec2((d-a)/(b-a),rho/H); }
float phaseR(float c){ return 3./(16.*PI)*(1.+c*c); }
float phaseM(float c){ const float g=.78; float k=3./(8.*PI)*(1.-g*g)/(2.+g*g); return k*(1.+c*c)/pow(max(1.+g*g-2.*g*c,1e-4),1.5); }
`;
export const TRANS_READ = /* glsl */`uniform sampler2D uTrans;
vec3 transAt(float r,float mu){ return textureLod(uTrans,transUV(r,mu),0.).rgb; }
// light reaching height r from a source at zenith cosine mu, with the planet's soft shadow
vec3 sunVis(float r,float mu){ float hc=-sqrt(max(0.,1.-Rg*Rg/(r*r))); return transAt(r,mu)*smoothstep(-.0055,.0055,mu-hc); }
`;
export const F_TRANS = /* glsl */`precision highp float; uniform vec2 uRes; out vec4 o; ${ATMOS}
void main(){ vec2 uv=(gl_FragCoord.xy-.5)/(uRes-1.); float H=sqrt(Rt*Rt-Rg*Rg),rho=H*uv.y,r=sqrt(rho*rho+Rg*Rg),a=Rt-r,b=rho+H,d=a+uv.x*(b-a); float mu=d==0.?1.:clamp((H*H-rho*rho-d*d)/(2.*r*d),-1.,1.);
  vec3 od=vec3(0.),sR,e; float sM,dt=d/40.; for(int i=0;i<40;i++){ float t=(float(i)+.5)*dt; medium(max(0.,sqrt(r*r+t*t+2.*r*mu*t)-Rg),sR,sM,e); od+=e*dt; } o=vec4(exp(-od),1.); }`;
export const F_MS = /* glsl */`precision highp float; uniform vec2 uRes; uniform float uAlbedo; out vec4 o; ${ATMOS} ${TRANS_READ}
void main(){ vec2 uv=(gl_FragCoord.xy-.5)/(uRes-1.); float cs=uv.x*2.-1.,r=Rg+max(.005,uv.y*(Rt-Rg)*.999); vec3 s=vec3(sqrt(1.-cs*cs),cs,0.),L=vec3(0.),F=vec3(0.);
  for(int i=0;i<8;i++)for(int j=0;j<8;j++){ float th=PI*2.*(float(i)+.5)/8.,ct=1.-2.*(float(j)+.5)/8.,st=sqrt(1.-ct*ct); vec3 d=vec3(cos(th)*st,ct,sin(th)*st);
    float g=rayGround(r,d.y),tm=g>0.?g:raySphere(r,d.y,Rt),dt=tm/20.; vec3 T=vec3(1.),sR,e; float sM;
    for(int k=0;k<20;k++){ float t=(float(k)+.3)*dt; float rr=sqrt(r*r+t*t+2.*r*d.y*t); float mu=(r*cs+t*dot(d,s))/rr; medium(max(0.,rr-Rg),sR,sM,e); vec3 S=sR+sM,Ts=exp(-e*dt),I=(1.-Ts)/max(e,1e-7); L+=T*I*S*sunVis(rr,mu)/(4.*PI); F+=T*I*S; T*=Ts; }
    if(g>0.){ float mu=(r*cs+g*dot(d,s))/Rg; L+=T*uAlbedo/PI*max(mu,0.)*sunVis(Rg+.01,mu); } }
  L/=64.; F/=64.; o=vec4(L/(1.-min(F,.98)),1.); }`;  // isotropic: 4pi integral * 1/(4pi)
/** sky-view: u = azimuth from the sun (0..pi, denser near it), v = sqrt(elevation/90deg). Upper hemisphere only. */
export const SKYVIEW_READ = /* glsl */`uniform sampler2D uSkyView; uniform vec3 uLightDir;
vec3 skyView(vec3 d){ vec2 h=normalize(d.xz+vec2(1e-6,0.)),s=normalize(uLightDir.xz+vec2(1e-6,0.)); float u=sqrt(clamp(.5-.5*dot(h,s),0.,1.)),v=sqrt(clamp(asin(clamp(d.y,0.,1.))/(.5*PI),0.,1.)); return textureLod(uSkyView,vec2(u,v)*vec2(191./192.,127./128.)+vec2(.5/192.,.5/128.),0.).rgb; }
`;
export const F_SKYVIEW = /* glsl */`precision highp float; uniform vec2 uRes; uniform sampler2D uMS; uniform vec3 uE; uniform float uSunMu,uCamR; out vec4 o; ${ATMOS} ${TRANS_READ}
void main(){ vec2 uv=(gl_FragCoord.xy-.5)/(uRes-1.); float ca=1.-2.*uv.x*uv.x,el=uv.y*uv.y*.5*PI; vec3 d=vec3(cos(el)*ca,sin(el),cos(el)*sqrt(max(0.,1.-ca*ca))),s=vec3(sqrt(1.-uSunMu*uSunMu),uSunMu,0.);
  float r=uCamR,tm=raySphere(r,d.y,Rt),c=dot(d,s),pR=phaseR(c),pM=phaseM(c); vec3 T=vec3(1.),L=vec3(0.),sR,e; float sM,t0=0.; const float N=36.;
  for(float i=1.;i<=N;i++){ float q=i/N,t1=tm*q*q*mix(q,1.,.35),dt=t1-t0,t=t0+dt*.4; float rr=sqrt(r*r+t*t+2.*r*d.y*t),mu=(r*uSunMu+t*c)/rr; medium(max(0.,rr-Rg),sR,sM,e);
    vec3 ms=textureLod(uMS,vec2(mu*.5+.5,(rr-Rg)/(Rt-Rg))*(31./32.)+.5/32.,0.).rgb,S=(sR*pR+sM*pM)*sunVis(rr,mu)+(sR+sM)*ms,Ts=exp(-e*dt); L+=T*S*(1.-Ts)/max(e,1e-7); T*=Ts; t0=t1; }
  o=vec4(min(L*uE,vec3(600.)),1.); }`;

/** Cloud density field in metres. Curved earth. */
export const CLOUD_DENS = /* glsl */`
precision highp sampler3D;
uniform sampler3D uShape,uDetail; uniform sampler2D uWeather; uniform vec4 uCl,uCl2,uCl3,uMix; uniform vec3 uWindOff;
// uCl: base, thickness, coverage, extinction/m   uCl2: stratiform 0..1, erosion, evolve offset, top variation   uMix: weather channel weights   uCl3: anvil, -, -, -
float clRemap(float v,float a,float b,float c,float d){ return c+(v-a)/max(b-a,1e-4)*(d-c); }
float coverAt(vec2 p){ p-=uWindOff.xy; vec4 w=textureLod(uWeather,p/32768.,0.); float lo=textureLod(uWeather,p.yx/91000.+.31,0.).g; float v=dot(vec4(w.r,lo,w.b,w.a),uMix);
  return clamp(clRemap(v+(lo-.5)*.25*(1.-uCl2.x),1.-uCl.z,1.-uCl.z*.28,0.,1.),0.,1.); }
float densityAt(vec3 p,float h,float cov,bool hq){ // p world xz + curvature-free h
  float th=uCl.y*mix(mix(.3,1.,cov),1.,uCl2.w),f=(h-uCl.x)/th; if(f<=0.||f>=1.||cov<=0.) return 0.;
  vec3 q=vec3(p.x-uWindOff.x-f*uWindOff.z*220.,h,p.z-uWindOff.y);
  float prof=mix(smoothstep(0.,.09,f)*pow(1.-f,.55)*1.12,smoothstep(0.,.18,f)*smoothstep(1.,.55,f),uCl2.x);
  float s=textureLod(uShape,q/vec3(5200.,4300.,5200.)+vec3(0.,uCl2.z,0.),0.).r; s=mix(s,.62+.38*s,uCl2.x*.75);
  float d=clRemap(s,1.-cov*prof*1.12,1.,0.,1.); if(d<=0.) return 0.;
  if(hq){ float e=textureLod(uDetail,q/780.+vec3(0.,uCl2.z*3.,0.),0.).r; e=mix(e,1.-e,clamp(f*5.,0.,1.)); d=clRemap(d,e*uCl2.y*(1.-.55*d),1.,0.,1.); }
  return clamp(d*mix(2.4,1.6,uCl2.x),0.,1.)*mix(.55,1.25,f)*uCl.w; }
const float RE2=12742000.;
`;
/** dome parameterisation: x = azimuth, y = elevation, denser at the horizon; signed variant covers the full sphere for a camera in or above the clouds. */
export const DOME_MAP = /* glsl */`
vec2 domeUV(vec3 d,float full){ float a=atan(d.x,-d.z)/6.28318530718+.5,e=asin(clamp(d.y,-1.,1.))/1.57079632679; float v=pow(abs(e),.62)*sign(e); return vec2(a,full>.5?.5+.5*v:max(v,0.)); }
vec3 domeDir(vec2 uv,float full){ float v=full>.5?uv.y*2.-1.:uv.y,e=pow(abs(v),1./.62)*sign(v)*1.57079632679,a=(uv.x-.5)*6.28318530718; return vec3(sin(a)*cos(e),sin(e),-cos(a)*cos(e)); }
`;
/** One texel = (sunlight scatter, ambient scatter, distance/20 km, alpha): lighting-colour free, so colours can change every frame. */
export const F_DOME = /* glsl */`precision highp float; uniform vec2 uRes; uniform vec3 uCam,uLightDir; uniform float uFull,uSeed; out vec4 o; ${CLOUD_DENS} ${DOME_MAP}
float hg(float c,float g){ return (1.-g*g)/(12.566*pow(max(1.+g*g-2.*g*c,1e-4),1.5)); }
float ign(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }
void main(){ vec3 d=domeDir(gl_FragCoord.xy/uRes,uFull); o=vec4(0.); if(uCl.z<.01) return;
  float a=(1.-d.y*d.y)/RE2,b=d.y,h0=uCl.x,h1=uCl.x+uCl.y,cy=max(uCam.y,1.),t0=0.,t1; // height(t)=cy+b t+a t^2
  #define ROOT(H,S) ((-b+(S)*sqrt(max(b*b-4.*a*(cy-(H)),0.)))/(2.*a+1e-12))
  #define UP(H) (2.*((H)-cy)/(b+sqrt(max(b*b+4.*a*((H)-cy),1e-9))))
  if(cy<h0){ t0=UP(h0); t1=UP(h1); }
  else if(cy<h1){ t1=(b<0.&&b*b-4.*a*(cy-h0)>0.)?ROOT(h0,-1.):UP(h1); }
  else { if(b>=0.||b*b-4.*a*(cy-h1)<0.) return; t0=ROOT(h1,-1.); t1=b*b-4.*a*(cy-h0)>0.?ROOT(h0,-1.):ROOT(h1,1.); }
  const float FAR=95000.; if(t0>FAR) return; t1=min(min(t1,t0+42000.),FAR); float len=t1-t0;
  float jit=ign(gl_FragCoord.xy+uSeed*5.588238); float st=clamp(len/float(STEPS),uCl.y/float(STEPS)*1.2,900.); 
  float c=dot(d,uLightDir),T=1.,S=0.,A=0.,D=0.,W=0.,t=t0+st*jit; vec2 ld=uLightDir.xz; float ly=max(uLightDir.y,-.02);
  vec3 ph=vec3(mix(hg(c,.82),hg(c,-.22),.32),mix(hg(c,.45),hg(c,-.12),.35),hg(c,.12)); ph.x=min(ph.x,2.2);
  float gap=0.;
  for(int i=0;i<STEPS+STEPS/2;i++){ if(t>t1||T<.015) break; float h=cy+b*t+a*t*t; vec3 p=uCam+d*t; float cov=coverAt(p.xz);
    float dn=cov>0.?densityAt(p,h,cov,true):0.; float s=st*(1.+t/60000.);
    if(dn>1e-5){ if(gap>.5){ t-=s*.5; gap=0.; continue; } // refine the entry
      float od=0.,ls=uCl.y*.05,lt=0.; for(int k=0;k<LSTEPS;k++){ lt+=ls*.5; vec3 lp=vec3(p.x+ld.x*lt,0.,p.z+ld.y*lt); float lh=h+ly*lt; float lc=coverAt(lp.xz); od+=densityAt(lp,lh,lc,k<1)*ls; lt+=ls*.5; ls*=1.75; }
      float f=(h-uCl.x)/uCl.y,al=1.-exp(-dn*s); float pw=1.-.55*exp(-od*3.-dn*160.)*(1.-smoothstep(.2,.9,c));
      float sc=(ph.x*exp(-od)+.62*ph.y*exp(-od*.38)+.42*ph.z*exp(-od*.13))*pw*2.35;
      vec2 wq=p.xz-uWindOff.xy; float bt=.55*textureLod(uWeather,wq/12500.,0.).b+.45*textureLod(uWeather,wq.yx/4700.,0.).a; // relief of the undersides
      float am=mix(mix(.30,.46,bt)*(1.15-.4*cov),1.,smoothstep(0.,.85,f))*mix(1.,.66+.34*exp(-dn*220.),1.-uCl2.x)*mix(1.,.45+1.1*bt,uCl2.x*(1.-f));
      S+=T*al*sc; A+=T*al*am; D+=T*al*t; W+=T*al; T*=1.-al; t+=s;
    } else { gap=1.; t+=s*(cov>0.?1.:1.7); } }
  float al=1.-T; al=al>.985?1.:al; float fade=1.-smoothstep(FAR*.55,FAR,t0); 
  o=vec4(S,A,W>0.?D/W*al/20000.:0.,al)*fade; }`;
export const F_CSHADOW = /* glsl */`precision highp float; uniform vec2 uRes; uniform vec4 uRect; uniform vec3 uLightDir; out vec4 o; ${CLOUD_DENS}
void main(){ vec2 g=uRect.xy+gl_FragCoord.xy/uRes*uRect.z; float iy=1./max(uLightDir.y,.03),od=0.; const float N=10.; for(float i=0.;i<N;i++){ float h=uCl.x+uCl.y*(i+.5)/N; vec3 p=vec3(g.x+uLightDir.x*iy*h,h,g.y+uLightDir.z*iy*h); od+=densityAt(p,h,coverAt(p.xz),false); }
  od*=uCl.y/N*min(iy,4.); o=vec4(.06+.94*exp(-od*.45)); }`;

/** Final sky. Variants: ENV (cube capture: no discs, ground below), PROBE (CPU read-back), default (screen). */
export const F_SKY = /* glsl */`precision highp float; precision highp int; ${ATMOS} ${TRANS_READ} ${SKYVIEW_READ} ${FOG} ${DOME_MAP}
uniform vec3 uCamPos; uniform sampler2D uDomeA,uDomeB,uCirrus,uMoonTex; uniform vec4 uDomeAP,uDomeBP,uDomeAM,uDomeBM; uniform vec2 uDomeRes; uniform float uDomeMix; // P: cam xyz at capture, full flag; M: wind shift since capture xz, layer mid height, valid
uniform vec3 uCloudSun,uCloudAmb,uGround,uGlow,uGlowZ,uDiscSun,uMoonCol,uMoonDir,uSunD,uMoonX,uMoonY,uFlashCol; uniform vec4 uCir,uFlash,uBow,uVeil; uniform vec3 uCirOff; uniform float uNightK,uOver,uTimeS,uDuskK,uRelief; // uBow: colour of the rainbow, .w how much of it; uVeil: rain falling far away: amount, slant, drift, base of the cloud
#ifdef SMOOTH
precision highp sampler3D; uniform sampler3D uDetail; uniform float uCl2x; uniform vec4 uPuff; // small billows added to the cumulus when it is drawn: wind offset xz, amount, texels per metre x pixel angle
#endif
#ifdef SCREEN
in vec3 vDir;
#endif
vec4 bspl(sampler2D s,vec2 uv,vec2 r){ vec2 p=uv*r-.5,f=fract(p); p-=f; vec2 f2=f*f,f3=f2*f,w0=(1.-f)*(1.-f)*(1.-f)/6.,w1=(4.-6.*f2+3.*f3)/6.,w3=f3/6.,w2=1.-w0-w1-w3,g0=w0+w1,g1=w2+w3,h0=(p-.5+w1/g0)/r,h1=(p+1.5+w3/g1)/r;
  return (textureLod(s,h0,0.)*g0.x+textureLod(s,vec2(h1.x,h0.y),0.)*g1.x)*g0.y+(textureLod(s,vec2(h0.x,h1.y),0.)*g0.x+textureLod(s,h1,0.)*g1.x)*g1.y; }
vec4 dome(sampler2D s,vec3 d,vec4 P,vec4 M){ if(M.w<.5) return vec4(0.); float dist;
  if(P.w>.5){ vec4 q=textureLod(s,domeUV(d,1.),0.); dist=q.a>.02?q.b/q.a*20000.:8000.; }
  else { float a=(1.-d.y*d.y)/12742000.,b=max(d.y,0.),H=max(M.z-uCamPos.y,50.); dist=2.*H/(b+sqrt(b*b+4.*a*H)); }
  vec3 x=normalize(d*dist+uCamPos-P.xyz-vec3(M.x,0.,M.y)); if(P.w<.5) x.y=max(x.y,0.);
  #ifdef SMOOTH
  return bspl(s,domeUV(x,P.w),uDomeRes);
  #else
  return textureLod(s,domeUV(x,P.w),0.);
  #endif
}
float h13(vec3 p){ p=fract(p*.1031); p+=dot(p,p.zyx+31.32); return fract((p.x+p.y)*p.z); }
float hg(float c,float g){ return (1.-g*g)/(12.566*pow(max(1.+g*g-2.*g*c,1e-4),1.5)); }
#ifndef ENV
float mn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h13(vec3(i,0.)),h13(vec3(i+vec2(1,0),0.)),f.x),mix(h13(vec3(i+vec2(0,1),0.)),h13(vec3(i+vec2(1,1),0.)),f.x),f.y); }
/** mist beyond the edge of the map along a view ray: how much of it (0..1), and the light and shade of its top seen from above */
float ebD; vec2 edgeBank(vec3 d){ vec2 eo=edgeUV(uCamPos.xz),ed=edgeUV(d.xz); float t=edgeRay(eo,ed,60.); ebD=t; vec2 p=uCamPos.xz+d.xz*t; float land=edgeLand(p.y);
  if(d.y<0.){ float q=(uCamPos.y-land-105.)/-d.y; if(q<0.) return vec2(1.,0.); ebD=max(q,t); p=uCamPos.xz+d.xz*q; return vec2(1.,smoothstep(0.,700.,-edgeIn(p))*((edgeTop(p)-122.)*.0156*exp(-q*.00008)+(mn(p*.0042+uMist.z)+.5*mn(p*.0113-uMist.z)-.75)*1.3*exp(-q*.00022))); }
  float y=uCamPos.y+d.y*t,u=p.x-p.y; if(y-land>224.) return vec2(0.); /* above the highest it can reach: no noise needed */ float w=(mn(vec2(u,y*2.2)*.0105+vec2(uMist.z*3.,0.))+.5*mn(vec2(u,y*2.)*.031)-.75)*70.*exp(-t*.0004); return vec2(smoothstep(0.,1.,(edgeTop(p)*.9+w-y+land)*.0125),0.); }
#endif
vec4 sky(vec3 d,float disc){
  vec3 du=normalize(vec3(d.x,max(d.y,.0015),d.z)); float camR=Rg+.08+max(uCamPos.y,0.)*.001; float csun=dot(d,uSunD);
  vec3 col=skyView(du); float el=max(d.y,0.),north=.5-.5*du.z*1.; vec3 fogc=skyFogColor(d);
  vec3 glow=(uGlowZ+uGlow*(exp(-el*5.5)*.8+.2*exp(-el*1.6)))*mix(.5,1.,smoothstep(.1,.9,north)); col+=glow;
  #ifdef SCREEN
  if(uCir.w>0.){ float l=dot(col,vec3(.2126,.7152,.0722)); col=max(mix(vec3(l),col,1.-.13*uCir.w),0.)*(1.-.46*uCir.w*smoothstep(0.,.45,el)); }
  #endif
  float mask=1.; float cm=dot(d,uMoonDir);
  if(disc>.5&&(csun>.9999||cm>.82)){ vec3 Tv=transAt(camR,max(du.y,.002)); const float R=.00475; float th=csun>.9999?acos(min(csun,1.)):1.; if(th<R*1.4){ float q=clamp(1.-th*th/(R*R),0.,1.),w=smoothstep(R*1.08,R*.94,th); col+=uDiscSun*Tv*w*(.35+.65*sqrt(q)); }
    if(cm>.9999){ const float RM=.0056; vec2 q=vec2(dot(d,uMoonX),dot(d,uMoonY))/RM; float r2=dot(q,q); if(r2<1.1){ vec3 n=uMoonX*q.x+uMoonY*q.y-uMoonDir*sqrt(max(0.,1.-r2)); float l=clamp(dot(n,uSunD)*1.15+.02,0.,1.); float w=smoothstep(1.05,.93,r2); mask=1.-w; col+=uMoonCol*Tv*w*(pow(l,.65)*textureLod(uMoonTex,q*.5+.5,0.).r+.004); } }
    col+=uMoonCol*Tv*.0006*(pow(max(cm,0.),900.)*6.+pow(max(cm,0.),90.)); }
  float opa=0.;
  // --- cirrus sheet at 9 km
  if(uCir.x+uCir.y>.01&&d.y>.004&&uCamPos.y<8000.){ float a=(1.-d.y*d.y)/12742000.,H=9000.-uCamPos.y,t=2.*H/(d.y+sqrt(d.y*d.y+4.*a*H)); vec2 p=uCamPos.xz+d.xz*t-uCirOff.xy; mat2 rot=mat2(.83,-.557,.557,.83); vec2 q=rot*p;
    vec2 c1=texture(uCirrus,q/46000.).rg,c2=texture(uCirrus,(q.yx*vec2(1.,-1.)+9000.)/71000.*mat2(.96,.28,-.28,.96)).rg; float veil=c2.g;
    float cd=uCir.x*(c1.r*(.45+1.1*c2.r)+.32*c2.r*c2.r)+uCir.y*(c1.g*.8)*(.4+c2.g)+uCir.z*(.3+.5*veil); cd*=smoothstep(.0,.12,d.y); float al=1.-exp(-cd*1.5/max(d.y+.25,.35)); float cth=dot(d,uLightDir);
    vec3 ls=uCloudSun*sunVis(Rg+9.,uLightDir.y); vec3 cc=ls*(hg(cth,.72)*.55+.105+.05*exp(-pow((cth-.9272)*90.,2.)))+uCloudAmb*.75+glow*.6; float th=exp(-t*2.6e-5/(1.+uCamPos.y*.001)); vec3 ce=mix(skyView(du),cc,vec3(th)); al*=mix(.35,1.,th); col=mix(col,ce,al); opa=al*.8; }
  // --- cumulus / stratus dome
  vec4 A=dome(uDomeA,d,uDomeAP,uDomeAM),B=dome(uDomeB,d,uDomeBP,uDomeBM),c=mix(A,B,uDomeMix);
  #ifdef SMOOTH
  if(uPuff.z>0.&&c.a>.004&&c.a<=1.&&d.y>0.){ float ds=c.b/c.a*20000.; float sc=mix(1.,.38,uCl2x); vec3 p=(uCamPos+d*ds-vec3(uPuff.x,0.,uPuff.y))*sc; float lod=log2(max(ds*uPuff.w*sc,1.)),k=uPuff.z*(1.-smoothstep(1.8,3.6,lod));
    if(k>0.){ float n=textureLod(uDetail,p/430.,lod).r-.5,e=(1.-uCl2x)*clamp(k*(.6-n*1.5),0.,.9)*pow(max(4.*c.a*(1.-c.a),0.),.35),a=clamp((c.a-e)/(1.-e),0.,1.); c*=a/c.a; float r=1.+n*k*.38; c.r*=r; c.g*=.5+.5*r; } }
  #endif
  if(c.a>.002){ float dist=c.b/c.a*20000.,hc=.0012*max(uDomeAM.z,300.); vec3 ls=uCloudSun*sunVis(Rg+hc,uLightDir.y); float shade=c.g/c.a; if(uRelief>0.) c.g*=pow(clamp(shade*2.1,.2,2.2),uRelief); vec2 q=(uCamPos+d*dist).xz; float town=exp(-dot(q-vec2(300.,-2500.),q-vec2(300.,-2500.))/(9.e7))+.55*smoothstep(3000.,-6000.,q.y);
    vec3 cc=ls*c.r+uCloudAmb*c.g+c.a*(uGlow*town*mix(clamp(2.9-2.7*shade,.25,2.4),2.3-1.3*shade,uOver)*(.2-.1*uOver)+uGlowZ*mix(.7,2.,uOver));
    if(uOver>0.) cc=mix(cc,dot(cc,vec3(.2126,.7152,.0722))*vec3(.84,1.,1.19),.85*uOver*(1.-uNightK)); // a closed deck is blue-grey, not the colour of the sun behind it
    if(uDuskK>0.){ float w=.5+.5*dot(normalize(d.xz+1e-5),uFogSun.xz); cc+=fogc*vec3(1.06,.92,.9)*c.a*uDuskK*w*w*w*exp(-max(d.y,0.)*2.2)*clamp(2.4-3.1*shade,.08,1.8); } // afterglow on the undersides
    if(uFlash.w>0.) cc+=c.a*uFlashCol*uFlash.w*(1.5-shade)*(.05+.62*exp(-pow(distance(q,uFlash.xy)/uFlash.z,2.)));
    float Th=exp(-dist*(uFogBeta.g*.75+4.e-6)*mix(1.,.5,smoothstep(0.,2500.,uCamPos.y))); vec3 far=mix(skyView(du)+glow,fogc,max(uOver,.35)); cc=cc*Th+far*c.a*(1.-Th); col=col*(1.-c.a)+cc; opa=1.-(1.-opa)*(1.-c.a); }
  // --- everything below the horizon that no geometry covers: hazy ground seen through the same fog as the city
  float yb=max(uCamPos.y,2.); if(d.y<0.){ float t=min(yb/max(-d.y,1e-5),2.5e5); vec3 g=uGround;
    #ifdef ENV
    g=mix(fogc*.55,uGround,smoothstep(0.,.35,-d.y)); t=min(t,2500.);
    #endif
    vec3 T=skyHaze(uCamPos,uCamPos+d*t,t,0.); T*=T; col=mix(fogc,g,T); opa=1.; }
  else { float tau=skyFogTau(uCamPos.y,uCamPos.y+d.y*2.e5,2.e5); float hz=exp(-d.y*mix(130.,45.,uOver)); float T=exp(-tau)*(1.-hz); col=mix(fogc,col,T); opa=1.-(1.-opa)*T; }
  #ifndef ENV
  if(uVeil.x>0.&&d.y>0.&&d.y<.4){ vec2 h=normalize(d.xz); h+=vec2(-h.y,h.x)*uVeil.y*d.y; float n=mn(h*4.3+uVeil.z)+.10*sin(h.x*23.+h.y*17.+uVeil.z*5.),s=.5+.5*sin(h.x*151.-h.y*97.)*sin(h.x*61.+h.y*83.); // showers under other parts of the cloud
    float v=uVeil.x*smoothstep(.36,.92,n)*(.8+.2*s)*smoothstep(.40,.02+.12*n,d.y); col=mix(col,(fogc+uFlashCol*uFlash.w*.12)*(.76+.1*s),v); opa=1.-(1.-opa)*(1.-v); }
  if(uBow.w>.002){ float a=acos(clamp(-csun,-1.,1.))*57.29578,x=(a-40.1)/2.5,y=(53.8-a)/3.4; vec3 q=(x-vec3(.80,.50,.22))/vec3(.21,.18,.17),w=(y-vec3(.80,.50,.22))/vec3(.21,.18,.17); col+=uBow.rgb*uBow.w*(exp(-q*q)+.3*exp(-w*w)+.10*smoothstep(1.,-.1,x)*smoothstep(28.,41.,a)); }
  if(d.y<.5||uMist.x+uMist.y>0.){ vec2 b=edgeBank(d); float k=exp(-uMist.x*300.-uMist.y); vec3 M=mistColor(fogc); if(b.x>0.) col=mix(col,(fogc+(M-fogc)*skyHaze(uCamPos,uCamPos+d*min(ebD,2.e4),min(ebD,2.e4),0.))*(1.+(.04+.12*uMist.w)*b.y),b.x); col=mix(M,col,k); opa=1.-(1.-opa)*(1.-b.x)*k; }
  #endif
  return vec4(col,opa*mask+1.-mask); }
`;
