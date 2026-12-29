import * as THREE from 'three';
/* One water shader for lake and inland water (INLAND). Radiance = Fresnel * (sky cube | planar reflection) + sun glitter + upwelling body light + foam/ice, then haze.
   Slopes that the mip chain filters out are not lost: they become slope variance, which widens the glitter, blurs and lifts reflections and damps Fresnel (Bruneton 2010). */

export const NOISE = /* glsl */`
float h21(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
vec2 h22(vec2 p){ vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); q+=dot(q,q.yzx+33.33); return fract((q.xx+q.yz)*q.zy); }
float vnoise(vec2 p){ vec2 i=floor(p),f=p-i; f=f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<4;i++){ s+=a*vnoise(p); p=mat2(1.6,1.2,-1.2,1.6)*p+17.3; a*=.5; } return s; }
`;
/** lake mask lookups; used by vertex and fragment stage */
export const MASK = /* glsl */`
uniform sampler2D uMFar,uMMid,uMFetch,uMTurb,uMInd; uniform highp sampler2DArray uMFine; uniform vec4 uMFarR,uMMidR;
float sq(float v){ return v*abs(v); }
ivec4 tileInfo(vec2 p){ ivec2 t=ivec2(floor(p/1024.))-ivec2(TX0,TZ0); if(t.x<0||t.y<0||t.x>=NTX||t.y>=NTZ) return ivec4(0); return ivec4(texelFetch(uMInd,t,0)*255.+.5); }
// signed distance to shore in m (+ = water); y = softness of the shore (0 dock wall .. 1 beach)
vec2 lakeSDF(vec2 p){
  vec2 q=(p-uMMidR.xy)*uMMidR.zw; float d,s=0.; vec2 e=min(q,1.-q);
  if(min(e.x,e.y)>.002){ vec2 m=textureLod(uMMid,q,0.).rg; d=sq((m.r*255.-128.)/127.)*400.; s=m.g; } else d=(textureLod(uMFar,(p-uMFarR.xy)*uMFarR.z,0.).r*255.-128.)/127.*uMFarR.w;
  int l=tileInfo(p).r; if(l>0){ vec2 u=(fract(p/1024.)*512.+1.)/514.; float f=(textureLod(uMFine,vec3(u,float(l-1)),0.).r*255.-128.)/127.*16.; d=mix(f,abs(f)<14.?f:sign(f)*max(abs(d),14.),smoothstep(12.,15.5,abs(f))); }
  return vec2(d,s); }
`;
/** wave field sampling (twin of Waves.amp / Waves.height) */
export const WAVES = /* glsl */`
uniform highp sampler2DArray uWv; uniform vec4 uWvN,uWvL[4],uWvO[4]; uniform float uWvV[9],uU10; uniform vec2 uWindDir;
float fetchAt(vec2 p){ vec2 q=(p-uMMidR.xy)*uMMidR.zw; vec4 f=textureLod(uMFetch,clamp(q,.002,.998),0.); vec2 w=uWindDir; vec4 k=vec4(max(w.y,0.),max(-w.x,0.),max(-w.y,0.),max(w.x,0.)); float o=max(abs(q.x-.5),abs(q.y-.5)); return mix(8.*exp2(dot(f,k*k)*12.5),40000.,smoothstep(.497,.52,o)); }
vec4 layerAmp(float U,float F){ U=max(U,.5); float wp=max(22.*pow(96.2/(U*max(F,4.)),.33333),8.4/U),lp=log2(61.6/(wp*wp)); vec4 x=clamp((lp-log2(vec4(uWvL[0].z,uWvL[1].z,uWvL[2].z,uWvL[3].z)/40.))/3.,0.,1.); return sqrt((.003+.00512*U)*.25)*x*x*(3.-2.*x); }
vec2 wvUV(int i,vec2 rel){ vec4 l=uWvL[i]; return vec2(rel.x*l.x+rel.y*l.y,-rel.x*l.y+rel.y*l.x)+uWvO[i].xy; }
float retained(float lod){ lod=clamp(lod,0.,7.99); int i=int(lod); return mix(uWvV[i],uWvV[i+1],fract(lod)); }
`;

export const LAKE_VERT = /* glsl */`
in vec4 aNode; in vec2 aRange; uniform vec3 uCam; out vec3 vRel; out vec3 vW; out float vH;
${MASK}${WAVES}
void main(){
  vec2 g=position.xz; float s=aNode.z,cell=s/GRID; vec2 w=aNode.xy+g*cell; float d=length(vec3(w-uCam.xz,uCam.y));
  float k=clamp((d-aRange.x)/(aRange.y-aRange.x),0.,1.); g-=fract(g*.5)*2.*k; w=aNode.xy+g*cell; vec2 rel=w-uCam.xz; float y=0.; d=length(vec3(rel,uCam.y));
  if(d<GEOM_FAR){ float F=fetchAt(w); vec4 a=layerAmp(uU10,F); vec2 sd=lakeSDF(w); float sh=clamp(sd.x/9.,.12,1.)*(1.-smoothstep(GEOM_FAR*.45,GEOM_FAR,d)); float e=cell*mix(1.,2.,k);
    for(int i=0;i<3;i++){ if(a[i]<.002) continue; float L=uWvL[i].z,l=log2(e*uWvN.x/L)+.6; vec2 u=wvUV(i,rel); vec4 o=uWvO[i]; float h=mix(textureLod(uWv,vec3(u,o.z),l).a,textureLod(uWv,vec3(u,mod(o.z+1.,uWvN.y)),l).a,o.w); y+=(h-.5)*8.*uWvN.z*a[i]*L*smoothstep(4.5,2.,l); } y*=sh; }
  vH=y; vW=vec3(w.x,y,w.y); vRel=vec3(rel.x,y-uCam.y,rel.y); vec4 vp=viewMatrix*vec4(vW,1.); gl_Position=projectionMatrix*vp;
  // far away the shore mask decides, not the depth test: pull the lake in front of coarse ground, and never let the far plane cut the horizon
  vec4 b=projectionMatrix*vec4(vp.xyz*(1.-.0025*smoothstep(1200.,9000.,d)),1.); gl_Position.z=b.z/b.w*gl_Position.w; 
#ifdef USE_REVERSED_DEPTH_BUFFER
  gl_Position.z=max(gl_Position.z,gl_Position.w*1.e-7); }
#else
  gl_Position.z=min(gl_Position.z,gl_Position.w*.999999); }
#endif
`;

export const INLAND_VERT = /* glsl */`
in vec4 aFlow; in float aKind; uniform vec3 uCam; out vec3 vRel; out vec3 vW; out vec4 vFlow; out float vKind; out float vH; uniform vec3 uTile;
void main(){ vec3 p=position+uTile; vW=p; vRel=p-uCam; vFlow=aFlow; vKind=aKind; vH=0.; vec4 vp=viewMatrix*vec4(p,1.); gl_Position=projectionMatrix*vp; vec4 b=projectionMatrix*vec4(vp.xyz*(1.-.0002-.003*smoothstep(200.,5000.,length(vRel))),1.); gl_Position.z=b.z/b.w*gl_Position.w; }
`;

export const FRAG = /* glsl */`
precision highp float; precision highp sampler2DArray; precision highp samplerCube;
in vec3 vRel; in vec3 vW; in float vH;
#ifdef INLAND
in vec4 vFlow; in float vKind;
#endif
uniform vec3 uCam,uSunDir,uSunColor,uSkyColor,uHorizonColor; uniform float uTime,uNight,uRain,uSnow,uIce,uSeason,uWarp; uniform float uWvAni;
uniform samplerCube uEnv; uniform vec2 uEnvI; // intensity, max lod
uniform sampler2D uRefl,uReflD; uniform mat4 uReflM,uReflI; uniform float uRevZ; uniform vec4 uReflP; // plane y, strength, 1/w, 1/h
uniform sampler2D uWake; uniform vec4 uWakeR; // x0,z0,1/size,strength
${NOISE}${MASK}${WAVES}
/*FOGDECL*/
vec3 envAt(vec3 d,float rough){ d.y=max(d.y,.004); return textureLod(uEnv,d,uEnvI.y*rough*(2.-rough)).rgb*uEnvI.x; }
vec4 wv(int i,vec2 u,vec2 dx,vec2 dy){ vec4 o=uWvO[i]; return mix(textureGrad(uWv,vec3(u,o.z),dx,dy),textureGrad(uWv,vec3(u,mod(o.z+1.,uWvN.y)),dx,dy),o.w); }
float ign(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }
// one drop ring per cell and period; returns slope
vec2 rings(vec2 p,float t){ vec2 s=vec2(0.); vec2 c=floor(p); for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){ vec2 q=c+vec2(i,j); float h=h21(q),k=t+h*7.; float n=floor(k),f=k-n; vec2 o=q+h22(q+n*19.7)-p; float r=length(o),x=(r-f*1.05)*26.; s-=o/max(r,1e-3)*cos(x)*exp(-x*x*.13)*(1.-f)*(1.-f)*step(h21(q+n),.75); } return s; }
void main(){
#ifdef EDGE_GLSL
  if(edgeIn(vW.xz)<0.) discard;
#endif
  vec2 P=vW.xz; float dist=length(vRel); vec3 V=-vRel/dist; vec2 vh=V.xz/max(length(V.xz),1e-4);
  vec2 dPx=dFdx(vRel.xz),dPy=dFdy(vRel.xz);
  float px=max(length(dPx),length(dPy)),pn=abs(dPx.x*dPy.y-dPx.y*dPy.x)/max(px,1e-6);   // long and short side of the pixel footprint, m
  float soft=0.,sd,F,turb=0.,flow=0.,foamA=0.,kind=0.,shade=1.; vec2 fl=vec2(0.);
#ifdef INLAND
  #ifdef FAR_MESH
  if(tileInfo(P).g>0) discard;
  #endif
  sd=vFlow.w; fl=vFlow.xy; flow=length(fl); foamA=vFlow.z; kind=vKind; F=clamp(sd*(kind>1.5?2.5:7.),4.,900.); soft=1.; bool pool=kind>1.5&&kind<2.5;
  float U=uU10*(pool?.35:.62);
#else
  vec2 m=lakeSDF(P); sd=m.x; soft=m.y; if(sd<-1.2-px*.0) discard; F=fetchAt(P); vec2 tq=(P-uMMidR.xy)*uMMidR.zw; turb=textureLod(uMTurb,clamp(tq,0.,1.),0.).r*4.05; float U=uU10; bool pool=false; kind=-1.;
#endif
  // --- wind patches: gust fronts, slicks and Langmuir streaks. They live downwind and are what the eye reads from the air
  vec2 wp=vec2(dot(P,uWindDir),dot(P,vec2(-uWindDir.y,uWindDir.x))); float tm=uTime;
  float g1=fbm(vec2(wp.x-tm*U*.55,wp.y)*vec2(.0042,.0075)),g2=fbm(vec2(wp.x-tm*U*.35,wp.y*1.7)*.021+g1*2.); float st=vnoise(vec2(wp.x*.004,wp.y*.055+g1*3.));
  float gust=clamp(.42+1.15*g1*1.05+.5*(g2-.47),.25,1.7); float slick=smoothstep(.56,.80,fbm(vec2(wp.x*.0021+tm*.002,wp.y*.0052)+vec2(9.,g2*.35)))*smoothstep(7.5,3.,U); gust*=1.-.72*slick; gust*=mix(1.,.82+.36*st,smoothstep(3.,8.,U));
  float lee=smoothstep(-1.,24.,sd); 
  vec4 amp=layerAmp(U,F)*vec4(1.,mix(1.,gust,.35),gust,gust*(pool?1.:1.05)); amp.zw*=mix(.55,1.,lee);
  // --- slopes from the four wave layers
  vec2 slope=vec2(0.); float va=1.2e-5,vc=1.2e-5,crest=0.; vec2 rot=vec2(0.);
  float lodPx=log2(px*uWvN.x),lodPn=log2(max(pn,px/uWvAni)*uWvN.x);
#ifdef INLAND
  float ph0=fract(tm*.22),ph1=fract(tm*.22+.5),pw=abs(ph0*2.-1.); vec2 adv0=-fl*(ph0-.5)/.22,adv1=-fl*(ph1-.5)/.22; float turbu=clamp(flow*.9,0.,1.);
  amp+=vec4(0.,0.,.022,.05)*turbu*turbu*(1.+2.*foamA); amp.yz*=pool?0.:1.;
#endif
  for(int i=0;i<4;i++){ if(amp[i]<.0015) continue; float lL=log2(uWvL[i].z),l1=lodPx-lL,l0=max(lodPn-lL,0.); float a2=amp[i]*amp[i]; va+=a2*.6*(1.-retained(l1)); vc+=a2*.4*(1.-retained(l0)); if(l1>8.5) continue;
    vec2 cs=uWvL[i].xy; vec2 dx=vec2(dPx.x*cs.x+dPx.y*cs.y,-dPx.x*cs.y+dPx.y*cs.x),dy=vec2(dPy.x*cs.x+dPy.y*cs.y,-dPy.x*cs.y+dPy.y*cs.x); vec4 w;
#ifdef INLAND
    if(flow>.02){ w=mix(wv(i,wvUV(i,vRel.xz+adv0),dx,dy),wv(i,wvUV(i,vRel.xz+adv1)+.37,dx,dy),pw); } else w=wv(i,wvUV(i,vRel.xz),dx,dy);
#else
    vec2 uv=wvUV(i,vRel.xz); w=wv(i,uv,dx,dy);
#endif
    vec2 s=(w.xy-.5)*6.4*amp[i]; s=vec2(s.x*cs.x-s.y*cs.y,s.x*cs.y+s.y*cs.x)*uWvL[i].z; slope+=s; if(i<3) crest+=(w.z-.32)*amp[i]*(i==0?1.4:1.); }
  // --- boat wakes (top-down buffer)
  float wakeFoam=0.; 
#ifndef INLAND
  { vec2 q=(P-uWakeR.xy)*uWakeR.z; vec2 e=min(q,1.-q); if(uWakeR.w>0.&&min(e.x,e.y)>0.){ vec4 w=texture(uWake,q); float k=smoothstep(0.,.05,min(e.x,e.y)); slope+=(w.xy)*k; wakeFoam=w.z*k; amp*=1.-.6*w.a*k; va+=w.a*.004*k; } }
  if(soft>.35&&sd<14.&&sd>-1.){ float b=smoothstep(14.,3.,sd)*smoothstep(-.5,2.,sd)*smoothstep(.35,.8,soft)*clamp(amp.y*14.+amp.x*10.,0.,1.); float w=1.2,x=(sd+tm*1.1+2.*vnoise(P*.07))*w; vec2 gs=vec2(lakeSDF(P+vec2(1.5,0.)).x-sd,lakeSDF(P+vec2(0.,1.5)).x-sd)/1.5; slope+=gs*sin(x)*.12*b*exp(-px*2.); }
#endif
  if(uRain>.01){ float k=exp(-px*22.); if(k>.02){ vec2 r=rings(P*2.3,tm*1.35)*.5+rings(P*3.7+31.,tm*1.7)*.4+rings(P*1.4+7.,tm*1.1)*.5; slope+=r*uRain*.32*k; } va+=uRain*.008*(1.-k); vc+=uRain*.008*(1.-k); }
  // --- ice: grey ice sheets with cracks and rafted snow near the walls, pancakes towards open water
  float ice=0.,iceSnow=0.; vec3 iceN=vec3(0.);
  if(uIce>.01&&!pool&&flow<.6){ float shelter=1.-smoothstep(300.,2600.,F); float n=fbm(P*.012+3.); float cover=uIce*(shelter*1.25+.25*smoothstep(60.,5.,sd))-n*.9+.12; 
    float sc=mix(.32,.09,smoothstep(.0,.5,cover)); vec2 c=P*sc+vec2(fbm(P*sc*.7),fbm(P*sc*.7+9.))*1.1; vec2 ci=floor(c); float d1=9.,d2=9.; vec2 id=vec2(0.); for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){ vec2 q=ci+vec2(i,j); vec2 o=q+.15+.7*h22(q); float d=distance(o,c); if(d<d1){ d2=d1; d1=d; id=q; } else d2=min(d2,d); }
    float edge=d2-d1,rnd=h21(id+4.); float w=clamp(px*sc*1.5,.012,.5); float plate=smoothstep(.05-w,.05+w,edge-mix(.13,-.02,smoothstep(.0,.35,cover))*(1.-min(w,1.)))*step(rnd,clamp(cover*2.6+.1,0.,1.)); ice=mix(plate,clamp(cover*1.6,0.,1.)*.92,smoothstep(.25,.6,w)); ice*=smoothstep(-.02,.06,cover); iceSnow=clamp(.35+.8*(rnd-.4)+.9*(fbm(P*.35)-.45)+.35*smoothstep(.12,.03,edge),0.,1.)*uSnow; slope*=1.-ice*.96; va*=1.-ice*.7; vc*=1.-ice*.7; }
  slope+=0.; float s2=dot(slope,slope); 
  // --- mean visible facet
  float cE=clamp(V.y,.0015,1.),hE=sqrt(1.-cE*cE); float sa=sqrt(va),a=hE/cE*sa; float lift=sa*a/sqrt(1.+a*a*.637); vec2 sl=slope; float along=dot(sl,vh); // n = (-slope,1); tilt towards the viewer is +vh
  vec3 N=normalize(vec3(-sl.x+vh.x*lift,1.,-sl.y+vh.y*lift)); float nv=dot(N,V); if(nv<.02){ N=normalize(N+V*(.02-nv)); nv=.02; }
  float sig=sqrt(va+vc); float fr=.02+.98*pow(1.-nv,5.*exp(-2.69*sig))/(1.+22.7*pow(sig,1.5));
  vec3 R=reflect(-V,N); R.y=abs(R.y); R=normalize(R); float rough=sqrt(sqrt(2.*(va+vc)*.5)*.9);
  vec3 sky=envAt(R,rough);
#ifdef INLAND
  // valley sides and trees around small water: they close off the low sky
  if(!pool){ float hgt=kind<.5?15.:12.,el=R.y/max(length(R.xz),1e-3),lim=hgt/(sd*1.6+9.); float occ=smoothstep(lim*1.25+rough*.4,lim*.55-rough*.3,el*(.75+.5*vnoise(vec2(atan(R.x,R.z)*9.+P.x*.03,P.y*.03)))); vec3 tree=mix(vec3(.05,.085,.03),vec3(.075,.062,.045),uSeason)*(uSkyColor*2.2+uSunColor*.07*max(uSunDir.y,0.)); sky=mix(sky,tree,occ*.93); shade=1.-.45*occ; }
#endif
  // --- skyline: trace a handful of facets through the mirrored view
  if(uReflP.y>.001&&abs(vW.y-vH-uReflP.x)<.35&&ice<.95){
    vec4 q0=uReflM*vec4(P.x,uReflP.x,P.y,1.); vec2 u0=q0.xy/q0.w; float D=3000.; if(all(lessThan(abs(u0-.5),vec2(.5)))){ float z=textureLod(uReflD,u0,0.).r; if(uRevZ>.5?z>1.e-6:z<.999999){ vec4 h=uReflI*vec4(u0*2.-1.,uRevZ>.5?z:z*2.-1.,1.); D=clamp(distance(h.xyz/h.w,vW),3.,20000.); } }
    vec3 acc=vec3(0.); float wS=0.,j=ign(gl_FragCoord.xy); vec2 pv=vec2(0.); vec2 across=vec2(-vh.y,vh.x); float fp=0.; float sc=sqrt(vc),sm=sa*mix(.72,.6,uNight);
    for(int i=0;i<RSAMP;i++){ float x=(float(i)+j)/float(RSAMP); float t=(x-.5)*2.; t=t*(1.05+1.15*t*t*t*t); // stratified gaussian quantile
      float ta=t*sm,tc=(fract(j*7.31+float(i)*.618)-.5)*1.6*sc; vec2 s=-sl+vh*ta+across*tc; vec3 n=normalize(vec3(s.x,1.,s.y)); float w=max(dot(n,V),0.); if(w<=0.) continue; vec3 r=reflect(-V,n); r.y=max(abs(r.y),.0008); r=normalize(r);
      vec4 q=uReflM*vec4(vW.x+r.x*D,uReflP.x+r.y*D,vW.z+r.z*D,1.); vec2 u=q.xy/q.w; vec3 c; vec2 e=min(u,1.-u); float in1=q.w>0.?smoothstep(0.,.03,min(e.x,e.y+.015)):0.;
      float spread=2.*sa*2.4/float(RSAMP)*D/(dist+D)*uReflP.w; float lod=clamp(log2(max(spread*1.2,.5)),0.,5.); 
      c=envAt(r,.12); if(in1>0.){ vec3 m=textureLod(uRefl,clamp(u,.001,.999),lod).rgb; m*=1.+uNight*4.5*smoothstep(.035,.30,max(m.r,m.g)); c=mix(c,m,in1); } // lamps and windows are far brighter than the tone-compressed facades: give the streaks that range back
      acc+=min(c,vec3(24.))*w; wS+=w; }
    if(wS>0.) sky=mix(sky,acc/wS,uReflP.y*(1.-smoothstep(.0,1.,rough*rough*.8)*.35)); }
  // --- upwelling light
  float cs=1.; /*CLOUDSHADOW*/
  float sunUp=max(uSunDir.y,0.); vec3 sunE=uSunColor*cs*shade; float muS=.75+.25*sunUp; vec3 Ed=sunE*sunUp*(1.-.02-.6*pow(1.-sunUp,5.))+uSkyColor*3.1416*.93; vec3 Eo=Ed/3.1416;
  vec3 col,K,Rinf,bott; float depth;
#ifdef INLAND
  if(pool){ depth=1.5*smoothstep(0.,.35,sd)+.1; K=vec3(.32,.065,.045); Rinf=vec3(.01,.05,.07); bott=vec3(.30,.62,.70); float ca=pow(clamp(1.-abs(crest*7.),0.,1.),3.); bott*=.8+.55*ca*exp(-px*9.); }
  else if(kind>3.5){ depth=4.; K=vec3(1.); Rinf=vec3(.10,.085,.06); bott=vec3(.1); }
  else { float dm=kind<.5?1.9:3.2; depth=dm*(1.-exp(-sd/(kind<.5?4.5:7.)))*(1.-.65*foamA)+.04; float md=fbm(P*.4); K=kind<.5?vec3(.95,1.05,1.7):vec3(.9,.75,1.25); Rinf=kind<.5?mix(vec3(.036,.032,.014),vec3(.05,.047,.028),smoothstep(15.,30.,sd)):vec3(.016,.026,.011); bott=mix(vec3(.12,.095,.06),vec3(.19,.165,.12),smoothstep(.35,.65,md)); }
#else
  float n1=fbm(P*.018),n2=fbm(P*.11); float open=smoothstep(600.,7000.,F);
  float beach=sd<0.?.0:mix(sd*.07,sd*.028,open)*(.75+.5*n1); float wall=.7+7.*smoothstep(0.,14.,sd); depth=mix(wall,max(beach,.02),smoothstep(.25,.6,soft)); depth=max(depth,.02);
  Rinf=mix(vec3(.0040,.0100,.0108),vec3(.0024,.0086,.0128),open); Rinf=mix(Rinf,vec3(.030,.034,.017),clamp(turb*(.75+.6*n1),0.,1.)*.85); Rinf*=.85+.35*n1; K=mix(mix(vec3(.75,.42,.50),vec3(.40,.16,.17),open),vec3(1.1,.8,1.1),clamp(turb,0.,1.)); 
  bott=mix(vec3(.38,.33,.24),vec3(.085,.10,.045),smoothstep(.40,.62,n2*.6+n1*.4)*smoothstep(.4,2.,depth)); if(soft<.3) bott=vec3(.09,.10,.07);
#endif
  float pth=depth*(1.+1./max(.66+.34*cE,.3)); vec3 T=exp(-K*pth); col=(Rinf*3.1416*(1.-T)+bott*T*.55)*Eo*1.; 
  // light through the crests when looking towards the sun
  float back=pow(clamp(dot(-V,uSunDir)*.5+.5,0.,1.),4.); col+=vec3(.012,.055,.045)*sunE*max(crest*3.+vH*1.2,0.)*back*.55*(1.-uNight);
  // --- foam
  float fm=0.; 
#ifndef INLAND
  float wc=clamp((U-6.2)/9.,0.,1.)*smoothstep(400.,9000.,F); if(wc>0.){ float fo=smoothstep(.62-.2*wc,.95-.2*wc,crest*4.2/max(sqrt(amp.x*amp.x+amp.y*amp.y)*14.,.6)*.55+.55*fbm(P*vec2(.21,.21)+tm*.12)); float near=exp(-px*.9); fm+=mix(wc*wc*.10,fo*fbm(P*2.7+crest*3.)*1.9,near)*wc; }
  { float wob=vnoise(P*.35+tm*.06),b=soft>.45?1.:0.; float sw=clamp(amp.y*9.+amp.x*12.,0.06,1.); float sx=sd-(sin(tm*.7+vnoise(P*.05)*9.)*.5+.5)*1.4*sw*b; float line=smoothstep(1.3+2.*sw*b,.0,abs(sx-.25))*b; float set=0.; if(b>.5){ float x=fract((sd+vnoise(P*.045)*5.+tm*1.05)/7.5); set=smoothstep(.72,.98,x)*smoothstep(1.,.985,x)*smoothstep(16.*sw+2.,1.5,sd)*smoothstep(.12,.5,sw); }
    float scum=(1.-b)*smoothstep(1.1,.1,sd)*.38*smoothstep(.35,.75,wob); float tx=smoothstep(.30,.72,fbm(P*3.1+vec2(tm*.13,-tm*.1))); tx=mix(.45,tx,exp(-px*4.)); fm+=(line*.75*sw+set*.9+scum)*tx*exp(-px*.35); }
  fm+=wakeFoam*mix(.55,smoothstep(.2,.75,fbm(P*2.1+tm*.1)+wakeFoam*.35),exp(-px*2.5));
#else
  if(foamA>.02){ float f=fbm((P-fl*tm)*vec2(1.7,1.7)*.9)*.6+fbm(P*3.3-fl*tm*2.)*.4; fm+=foamA*smoothstep(.62-.4*foamA,.85-.3*foamA,f)*1.1; }
#endif
  fm=clamp(fm,0.,1.); 
  // --- sun glitter, anisotropic gaussian slopes
  vec3 H=normalize(V+uSunDir); vec3 spec=vec3(0.); if(H.y>.05&&uSunDir.y>-.02){ vec2 z=H.xz/H.y+slope-vec2(0.); float za=dot(z,vh),zc=dot(z,vec2(-vh.y,vh.x)); float A=va+2.6e-5,C=vc+2.6e-5; float p=exp(-.5*(za*za/A+zc*zc/C))/(6.2832*sqrt(A*C)); float fh=.02+.98*pow(1.-clamp(dot(V,H),0.,1.),5.); float hy2=H.y*H.y; float cv=max(cE,.35*sa)+.02; spec=uSunColor*cs*fh*p/(4.*cv*hy2*hy2)*smoothstep(-.02,.01,uSunDir.y); spec=min(spec,vec3(90.)); }
  vec3 c=mix(col,sky,fr)+spec*(1.-ice*.8);
  // foam and ice are matte
  vec3 white=Eo*1.02; c=mix(c,white*.78,fm*.92);
  if(ice>0.){ vec3 gi=mix(vec3(.17,.205,.215),vec3(.86,.89,.93),iceSnow); c=mix(c,gi*Eo+envAt(reflect(-V,normalize(vec3(-slope.x,1.,-slope.y))),.45)*.05*(1.-iceSnow),ice); }
#ifdef INLAND
  c=max(c,vec3(0.));
#endif
  /*FOG*/
  gl_FragColor=vec4(c,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
