// Shared GLSL for the mesh trees, their impostors and the shadow casters.
export const N_MODEL = 32, FR = 6;                         // impostor frames per side (hemi-octahedral)
const COMMON = /* glsl */`
uniform float uTime; uniform vec2 uWind; uniform vec3 uCamPos; uniform vec3 uSunDir; uniform float uSnow; uniform vec4 uLod; uniform vec4 uPh[32]; uniform vec3 uSum[32]; uniform vec3 uAutA[32]; uniform vec3 uAutB[32]; uniform vec3 uBarkC[32]; uniform vec3 uBloom[32]; uniform vec4 uMod[${N_MODEL}];
attribute vec4 iA; attribute vec4 iB;
varying vec2 vFade; flat varying vec4 vPh; flat varying vec3 vSum; flat varying vec3 vAutA; flat varying vec3 vAutB; flat varying vec3 vBarkC; flat varying vec3 vBloom; varying vec4 vLeafV; // cell, rnd, ao, height
vec3 vegP, vegN;
float vHash(float x){ return fract(sin(x*127.1)*43758.5453); }
void vegTint(int tx,float seed){ vec4 p=uPh[tx]; float k=vHash(seed*7.3)-.5; p.y=clamp(p.y+k*.55*step(.02,p.y),0.,1.3); p.z=clamp(p.z+k*.45*step(.02,p.z)*step(p.z,.98),0.,1.); vPh=p;
  float a=vHash(seed*3.1),b=vHash(seed*5.7),c=vHash(seed*9.1); vec3 v=vec3(1.+(a-.5)*.20,1.+(b-.5)*.12,1.+(a-.5)*-.18)*(.86+.30*c); vSum=uSum[tx]*v; vAutA=mix(uAutA[tx],uAutB[tx],b*.55); vAutB=mix(uAutB[tx],uAutA[tx],c*.45); vBarkC=uBarkC[tx]*(.8+.4*a); vBloom=uBloom[tx]*(.92+.12*c); }
`;
export const MESH_VERT = COMMON + /* glsl */`
attribute vec4 aCen; attribute vec4 aMisc; varying vec2 vU;
void vegMain(){
  float code=iB.w+.5; int tx=int(mod(code,32.)); float seed=iB.z,cy=cos(iA.w),sy=sin(iA.w); vec3 S=vec3(iB.x,iB.y,iB.x),q=position*32.,c=aCen.xyz*32.; float flex=aMisc.z/255.,rnd=aMisc.y/255.; bool leaf=aMisc.x<100.;
  float gs=pow(S.x*S.x*S.y,1./3.); vec4 Mo=uMod[int(code/32.)]; vec3 cs=c*S; float clr=0.;
  if(Mo.z>0.){ float Ht=Mo.w*S.y,b=Mo.z; clr=max(b*S.y,min(2.8,.42*Ht)); cs.y=c.y<b?c.y*(c.y>0.?clr/b:S.y):clr+(c.y-b)/(Mo.w-b)*(Ht-clr); }      // pruned street form: branches start 2.5-3 m up
  vegP=cs+(q-c)*(leaf?mix(gs,min(gs,1.35)*.35+.65,.72):S.x); if(leaf&&clr>0.) vegP.y=max(vegP.y,clr-.30+.35*rnd);
  vec2 dv=vec2(cy*vegP.x+sy*vegP.z,-sy*vegP.x+cy*vegP.z); vegP.xz=dv; vegN=vec3(cy*normal.x+sy*normal.z,normal.y,-sy*normal.x+cy*normal.z);
  float w=length(uWind); vec2 wd=uWind/max(w,.01); float gust=.55+.45*sin(uTime*.43+dot(iA.xz,wd)*-.045+seed*2.)*sin(uTime*.17+iA.x*.013); float h=max(vegP.y,0.),ph=seed*40.+aCen.w*6.28;
  float bend=w*w*.00016*h*h/(3.+h*.35)*gust*(1.+.3*sin(uTime*(1.5-.03*h)+seed*9.)); float br=flex*w*.009*(.4+gust)*sin(uTime*(1.9+aCen.w)+ph);
  vegP.xz+=wd*bend+wd.yx*vec2(-1.,1.)*br*.6; vegP.y-=bend*bend*.5/(h+1.); vegP+=vec3(wd.x,.45,wd.y)*br;
  if(leaf){ float fl=sin(uTime*(4.5+3.*rnd)+ph*3.+uv.x*2.5)*w*.0042*uv.y; vegP+=vec3(fl,fl*.7,-fl); }
  vegP+=iA.xyz; float d=distance(uCamPos,(modelMatrix*vec4(iA.xyz+vec3(0.,uCamPos.y>iA.y+40.?0.:min(uCamPos.y-iA.y,12.),0.),1.)).xyz); vFade=vec2(smoothstep(uLod.x,uLod.y,d),smoothstep(uLod.z,uLod.w,d)); if(uLod.y<=uLod.x) vFade.x=1.1;
  vegTint(tx,seed); vLeafV=vec4(aMisc.x,rnd,aMisc.w/255.,q.y); vU=leaf?uv:vec2(uv.x*16.,uv.y*32.);
}
`;
/** needs uImpA/uImpB atlases; quad corners in position.xy */
export const IMP_VERT = COMMON + /* glsl */`
uniform float uResY; uniform float uGrid; uniform float uFramePx; varying vec2 vF0; varying vec2 vF1; varying vec2 vF2; flat varying vec2 vO0; flat varying vec2 vO1; flat varying vec2 vO2; flat varying vec3 vW; flat varying vec4 vRot; vec3 vegShift;
vec3 hemi(vec2 g){ vec2 p=g/${(FR - 1).toFixed(1)}*2.-1.; vec2 q=vec2(p.x+p.y,p.x-p.y)*.5; return normalize(vec3(q.x,1.-abs(q.x)-abs(q.y),q.y)); }
void frame(vec2 g,vec3 q,out vec2 f,out vec2 o,vec2 cell){ vec3 d=hemi(g),r=abs(d.y)>.999?vec3(1.,0.,0.):normalize(cross(vec3(0.,1.,0.),d)),u=cross(d,r); f=vec2(dot(q,r),dot(q,u)); o=cell+g; }
void vegMain(){
  float code=iB.w+.5; int tx=int(mod(code,32.)),mi=int(code/32.); vec4 M=uMod[mi]; float seed=iB.z,cy=cos(iA.w),sy=sin(iA.w); vec3 S=vec3(iB.x,iB.y,iB.x),ctr=iA.xyz+vec3(0.,M.x*S.y,0.),W=(modelMatrix*vec4(ctr,1.)).xyz;
  bool ortho=projectionMatrix[3][3]>.5; vec3 v=ortho?vec3(viewMatrix[0][2],viewMatrix[1][2],viewMatrix[2][2]):cameraPosition-W; float dist=length(uCamPos-W); vec3 d=vec3(cy*v.x-sy*v.z,v.y,sy*v.x+cy*v.z)/S; d.y=max(d.y,0.); d=normalize(d);
  vec3 r=d.y>.999?vec3(1.,0.,0.):normalize(cross(vec3(0.,1.,0.),d)),u=cross(d,r),q=r*position.x+u*position.y; vec2 cell=vec2(mod(float(mi),uGrid),floor(float(mi)/uGrid))*${FR.toFixed(1)};
  vec2 p=d.xz/(abs(d.x)+abs(d.y)+abs(d.z)),g=clamp((vec2(p.x+p.y,p.x-p.y)*.5+.5)*${(FR - 1).toFixed(1)},0.,${(FR - 1).toFixed(1)}-.001),fl=floor(g),fr=g-fl; vW=vec3(1.-max(fr.x,fr.y),min(fr.x,fr.y),abs(fr.x-fr.y)); vW*=vW; vW/=vW.x+vW.y+vW.z;
  frame(fl,q,vF0,vO0,cell); frame(fl+1.,q,vF1,vO1,cell); frame(fl+(fr.x>fr.y?vec2(1.,0.):vec2(0.,1.)),q,vF2,vO2,cell);
  vec3 P=q*M.y*S; P.xz=vec2(cy*P.x+sy*P.z,-sy*P.x+cy*P.z); float w=length(uWind); P.xz+=uWind*w*.00016*max(P.y+M.x*S.y,0.)*(.6+.5*sin(uTime*.9+seed*9.+iA.x*.05)); vegP=ctr+P; vegN=vec3(0.,1.,0.);
  vFade=vec2(smoothstep(uLod.x,uLod.y,dist),smoothstep(uLod.z,uLod.w,dist)); if(uLod.y<=uLod.x) vFade.x=1.1; if((!ortho&&vFade.x<=0.)||vFade.y>=1.) vegP=vec3(0.,-1e5,0.);
  float px=2.*M.y*max(S.x,S.y)/max(dist,1.)*projectionMatrix[1][1]*uResY*.5; vegTint(tx,seed); vRot=vec4(cy,sy,ortho?.6:clamp(log2(uFramePx/max(px,1.)),0.,3.),0.); vLeafV=vec4(0.,seed,1.,1.); vegShift=uSunDir*(M.y*.85*max(S.x,S.y*.6));
}
`;
const COLOR = /* glsl */`
varying vec2 vFade; flat varying vec4 vPh; flat varying vec3 vSum; flat varying vec3 vAutA; flat varying vec3 vAutB; flat varying vec3 vBarkC; flat varying vec3 vBloom; varying vec4 vLeafV; uniform float uSnow;
vec3 vegTrans=vec3(0.),vegNrm=vec3(0.,1.,0.); float vegAO=1.,vegLeaf=0.,vegRough=.9;
float vIgn(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }
vec3 leafColor(float lum,float id,float rnd){ float h1=fract(id*13.7+rnd*3.1),h2=fract(id*5.1+rnd*7.7),p=smoothstep(h1*.6,h1*.6+.4,vPh.y); vec3 a=mix(vAutA,vAutB,clamp(h2*1.3-.15,0.,1.))*(.8+.4*h1); vec3 s=vSum*vec3(.84+.36*h2,.86+.28*h2,.86+.16*h1); s=mix(s,s*vec3(1.35,1.12,.7),smoothstep(.93,1.,h1)); return mix(mix(s*mix(vec3(1.5,1.35,.9),vec3(1.),vPh.x),a,p),vBloom,vPh.w*.94)*lum; }
`;
export const MESH_FRAG = COLOR + /* glsl */`
uniform sampler2D uLeafA; uniform sampler2D uLeafB; uniform highp sampler2DArray uBark; varying vec2 vU;
void vegFrag(inout vec4 col,vec3 vp){
  float n=vIgn(gl_FragCoord.xy); if(n>=vFade.x||n<vFade.y) discard; vec2 dx=dFdx(vU),dy=dFdy(vU); vec3 px=dFdx(vp),py=dFdy(vp);
  if(vLeafV.x<100.){
    float cell=floor(vLeafV.x+.5); if(vPh.w>.01&&vLeafV.y<vPh.w*1.1) cell=14.; vec2 uv=(vec2(mod(cell,4.),3.-floor(cell/4.))+clamp(vU,.004,.996))*.25; dx*=.25; dy*=.25; vec3 A=textureGrad(uLeafA,uv,dx,dy).rgb,B=textureGrad(uLeafB,uv,dx,dy).rgb; float mip=max(0.,.5*log2(max(dot(dx,dx),dot(dy,dy))*4194304.)),gain=1.+min(mip,5.)*.28;
    float keep=step(vPh.z*1.01,fract(A.g*7.3+vLeafV.y*3.7)),up=cell>13.5&&cell<14.5?1.:smoothstep(0.,1.,vPh.x); float la=A.b*gain*keep*step(1.-up,fract(A.g*3.9+vLeafV.y)*.999+up*.001),tw=B.b*(gain+min(mip,5.)*.18);
    vec3 fc=cross(px,py); float fl=length(fc),edge=fl>1e-12?smoothstep(.04,.26,abs(dot(fc/fl,normalize(vp)))):0.; if(max(la,tw)*edge<.5) discard;
    vegAO=vLeafV.z; vec2 nt=B.rg*2.-1.;
    if(la>=.45){ float lum=A.r*1.72; col.rgb=leafColor(lum,A.g,vLeafV.y); if(!gl_FrontFacing) col.rgb=mix(col.rgb,vec3(dot(col.rgb,vec3(.3,.6,.1)))*vec3(1.05,1.1,.95),.30); vegLeaf=1.; vegRough=.60; vegTrans=col.rgb*vec3(1.06,1.12,.46); if(vPh.w>.3&&cell==14.) vegTrans=col.rgb*.8; }
    else { col.rgb=vBarkC*.62; nt=vec2(0.); vegRough=.95; vegAO=mix(.55,1.,vegAO); }
    vegNrm=vec3(nt,1.); float sn=uSnow*smoothstep(.15,.75,.5+.5*sin(A.g*40.+vLeafV.y*20.)*.6+vU.y*.3)*(vegLeaf>.5?.75:.55); col.rgb=mix(col.rgb,vec3(.86,.89,.94),sn);
  } else {
    float lay=floor(vLeafV.x-200.+.5); vec2 k=vec2(1.,1.15),uv=vU*k; vec3 b=textureGrad(uBark,vec3(uv,lay),dx*k,dy*k).rgb; float hh=vLeafV.w; vegAO=mix(.45,1.,smoothstep(0.,.9,hh))*mix(1.,.62,smoothstep(3.,9.,hh)*vPh.x*(1.-vPh.z)); col.rgb=vBarkC*(lay>2.5?b.r*1.12:.42+1.15*b.r*b.r*1.5);
    vec2 nt=b.gb*2.-1.; vegNrm=vec3(nt*1.25,1.); vegRough=.92; col.rgb*=mix(vec3(.72,.80,.62),vec3(1.),smoothstep(0.,1.6,hh+b.r));
  }
}
vec3 vegNormal(vec3 N,vec3 vp){
  if(vegLeaf>.5||vLeafV.x<100.) { vec3 m=N*vegNrm.z+vec3(vegNrm.xy*.45,.02); return dot(m,m)>1e-5?normalize(m):vec3(0.,0.,1.); }
  vec3 q0=dFdx(vp),q1=dFdy(vp); vec2 s0=dFdx(vU),s1=dFdy(vU); vec3 a=cross(q1,N),b=cross(N,q0),T=a*s0.x+b*s1.x,B=a*s0.y+b*s1.y; float m=max(dot(T,T),dot(B,B)); return m<1e-14?N:normalize(N*vegNrm.z-(T*vegNrm.x+B*vegNrm.y)*inversesqrt(m));
}
`;
export const IMP_FRAG = COLOR + /* glsl */`
uniform sampler2D uImpA; uniform sampler2D uImpB; uniform float uGrid; varying vec2 vF0; varying vec2 vF1; varying vec2 vF2; flat varying vec2 vO0; flat varying vec2 vO1; flat varying vec2 vO2; flat varying vec3 vW; flat varying vec4 vRot;
void tap(vec2 f,vec2 o,float w,inout vec4 A,inout vec4 B){ if(abs(f.x)>.985||abs(f.y)>.985||w<.02) return; vec2 uv=(o+f*.5+.5)/(uGrid*${FR.toFixed(1)}); A+=textureLod(uImpA,uv,vRot.z)*w; B+=textureLod(uImpB,uv,vRot.z)*w; }
void vegFrag(inout vec4 col,vec3 vp){
  float n=vIgn(gl_FragCoord.xy); if(n>=vFade.x||n<vFade.y) discard; vec4 A=vec4(0.),B=vec4(0.); tap(vF0,vO0,vW.x,A,B); tap(vF1,vO1,vW.y,A,B); tap(vF2,vO2,vW.z,A,B);
  if(A.a<.42-.07*vRot.z) discard; float ia=1./A.a; A.rgb*=ia; B*=ia; vec3 N=normalize(B.xyz*2.-1.+1e-4); vegNrm=vec3(vRot.x*N.x+vRot.y*N.z,N.y,-vRot.y*N.x+vRot.x*N.z); vegAO=clamp(B.w,0.,1.);
  float lf=smoothstep(.25,.6,A.b); lf*=step(vPh.z*.9,fract(A.g*7.3+vLeafV.y*3.7)*.98+.02*step(vPh.z,.5)); vec3 leaf=leafColor(A.r*1.72,A.g,vLeafV.y); col.rgb=mix(vBarkC*.62,leaf,lf); vegLeaf=lf; vegRough=mix(.95,.68,lf); { float sh=mix(.40,.86,smoothstep(.25,.95,vegAO))*mix(.72,1.,smoothstep(-.35,.6,vegNrm.y)); col.rgb*=mix(1.,sh,lf); vegTrans=leaf*vec3(1.06,1.12,.46)*lf*.45*sh; }
  float sn=uSnow*smoothstep(.1,.7,vegNrm.y+.25)*mix(.55,.72,lf); col.rgb=mix(col.rgb,vec3(.86,.89,.94),sn);
}
vec3 vegNormal(vec3 N,vec3 vp){ return normalize((viewMatrix*vec4(vegNrm,0.)).xyz); }
`;
export const LIGHT = /* glsl */`
void RE_Direct_Veg(const in IncidentLight directLight,const in vec3 geometryPosition,const in vec3 geometryNormal,const in vec3 geometryViewDir,const in vec3 geometryClearcoatNormal,const in PhysicalMaterial material,inout ReflectedLight reflectedLight){
  float nl=dot(geometryNormal,directLight.direction),occ=mix(.42,1.,vegAO); if(vegLeaf<.01){ vec3 e=directLight.color*saturate(nl)*occ; reflectedLight.directDiffuse+=e*BRDF_Lambert(material.diffuseColor); return; }
  float wr=saturate((nl+.22)/1.22); vec3 e=directLight.color*wr*occ; reflectedLight.directDiffuse+=e*BRDF_Lambert(material.diffuseColor); vec3 H=directLight.direction+geometryViewDir; float nh=saturate(dot(geometryNormal,H/max(length(H),1e-3))); nh*=nh; nh*=nh; nh*=nh; reflectedLight.directSpecular+=e*nh*.035*vegLeaf;
  float back=saturate(.35-nl*.65),fwd=pow(saturate(-dot(geometryViewDir,directLight.direction)),5.); reflectedLight.directDiffuse+=directLight.color*occ*BRDF_Lambert(vegTrans)*(back*.46+fwd*.8)*vegLeaf;
}
#undef RE_Direct
#define RE_Direct RE_Direct_Veg
`;
/** Bake pass: every frame of one model in one instanced draw, two targets (premultiplied by coverage). */
export const BAKE_VERT = /* glsl */`
precision highp float; in vec3 position; in vec3 normal; in vec2 uv; in vec4 aMisc; in float iFrame; uniform vec4 uTree; uniform vec4 uFit; uniform float uRev; out vec2 vU; out vec4 vL; out vec3 vN;
vec3 hemi(vec2 g){ vec2 p=g/${(FR - 1).toFixed(1)}*2.-1.; vec2 q=vec2(p.x+p.y,p.x-p.y)*.5; return normalize(vec3(q.x,1.-abs(q.x)-abs(q.y),q.y)); }
void main(){ vec2 g=vec2(mod(iFrame,${FR.toFixed(1)}),floor(iFrame/${FR.toFixed(1)})); vec3 d=hemi(g),r=abs(d.y)>.999?vec3(1.,0.,0.):normalize(cross(vec3(0.,1.,0.),d)),u=cross(d,r); float c=cos(uFit.w),s=sin(uFit.w); vec3 p=position*32.*uTree.w; p.xz=vec2(c*p.x+s*p.z,-s*p.x+c*p.z); p+=uTree.xyz-vec3(0.,uFit.x,0.);
  vN=vec3(c*normal.x+s*normal.z,normal.y,-s*normal.x+c*normal.z); vec2 f=vec2(dot(p,r),dot(p,u))/uFit.y; float z=dot(p,d)/uFit.y; vU=aMisc.x<100.?uv:vec2(uv.x*16.,uv.y*32.); vL=vec4(aMisc.x,aMisc.y/255.,aMisc.w/255.,uFit.z); vec2 k=((g+.5+f*.5)/${FR.toFixed(1)})*2.-1.; float d01=.5-z*.45; gl_Position=vec4(k,uRev>.5?1.-d01:d01*2.-1.,1.); }`;
export const BAKE_FRAG = /* glsl */`
precision highp float; layout(location=0) out vec4 oA; layout(location=1) out vec4 oB; in vec2 vU; in vec4 vL; in vec3 vN; uniform sampler2D uLeafA; uniform sampler2D uLeafB; uniform vec4 uP;
void main(){ if(vL.x<100.){ float cell=floor(vL.x+.5); if(uP.w>.01&&vL.y<uP.w*1.1) cell=14.; vec2 uv=(vec2(mod(cell,4.),3.-floor(cell/4.))+clamp(vU,.004,.996))*.25,s=fwidth(uv); vec3 A=texture(uLeafA,uv).rgb,B=texture(uLeafB,uv).rgb; float mip=max(0.,log2(max(s.x,s.y)*2048.)),gain=1.+min(mip,5.)*.28,up=cell==14.?1.:uP.x,keep=step(uP.z*1.01,fract(A.g*7.3+vL.y*3.7))*step(1.-up,fract(A.g*3.9+vL.y)*.999+up*.001); float la=A.b*gain*keep,tw=B.b*(gain+min(mip,5.)*.18); if(max(la,tw)<.5) discard; float lf=step(.45,la);
    oA=vec4(mix(.6,A.r,lf),vL.w>0.?vL.w:fract(A.g+vL.y*.37),lf,1.); oB=vec4(normalize(vN+vec3(B.rg*2.-1.,0.)*.3*lf)*.5+.5,vL.z); }
  else { oA=vec4(.6,.5,0.,1.); oB=vec4(normalize(vN)*.5+.5,.75); } }`;
export const DOWN_FRAG = /* glsl */`
precision highp float; layout(location=0) out vec4 oA; layout(location=1) out vec4 oB; in vec2 vU; uniform sampler2D tA; uniform sampler2D tB; uniform float uTexel; uniform float uSS;
void main(){ oA=vec4(0.); oB=vec4(0.); int n=int(uSS+.5); for(int i=0;i<n;i++) for(int j=0;j<n;j++){ vec2 o=(vec2(float(i),float(j))-.5*(uSS-1.))*uTexel; oA+=texture(tA,vU+o); oB+=texture(tB,vU+o); } oA/=uSS*uSS; oB/=uSS*uSS; }`;
