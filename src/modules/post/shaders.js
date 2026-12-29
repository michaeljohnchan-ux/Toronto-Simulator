// GLSL of the post pipeline. `D` helpers read the scene depth buffer (normal or reversed) as metres along the view axis.
export const DEPTH = /* glsl */`
uniform highp sampler2D tDepth; uniform vec4 uP; uniform vec4 uP2; uniform vec2 uRes; // uP: P0,P5,P8,P9 (jittered) ; uP2: P10,P14,reversed,-
float linD(float d){ float n=uP2.z>.5?d:d*2.-1.; return uP2.y/(n+uP2.x); }
float dAt(ivec2 p){ return linD(texelFetch(tDepth,clamp(p,ivec2(0),ivec2(uRes)-1),0).r); }
vec3 vpos(vec2 uv,float w){ vec2 n=uv*2.-1.; return vec3((n+uP.zw)*w/uP.xy,-w); }
float ign(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }
float lum(vec3 c){ return dot(c,vec3(.2126,.7152,.0722)); }
`;
export const AO = DEPTH + /* glsl */`uniform vec4 uA; // radius m, strength, frame, px per metre at 1 m
void main(){ ivec2 g=ivec2(gl_FragCoord.xy),ip=g*2; vec2 uv=(vec2(ip)+.5)/uRes; float w=dAt(ip); if(w>320.){ o=vec4(1.,w,0.,1.); return; } vec3 P=vpos(uv,w);
  // normal from the nearer neighbour on each axis
  float l=dAt(ip-ivec2(1,0)),r=dAt(ip+ivec2(1,0)),b=dAt(ip-ivec2(0,1)),t=dAt(ip+ivec2(0,1)); vec2 e=1./uRes;
  vec3 dx=abs(l-w)<abs(r-w)?P-vpos(uv-vec2(e.x,0.),l):vpos(uv+vec2(e.x,0.),r)-P,dy=abs(b-w)<abs(t-w)?P-vpos(uv-vec2(0.,e.y),b):vpos(uv+vec2(0.,e.y),t)-P; vec3 N=normalize(cross(dx,dy)),V=normalize(-P);
  float R=uA.x*(1.+w*.012),px=clamp(R*uA.w/w,3.,uRes.y*.09),n1=fract((float(((g.x+g.y)&3)*4+(g.x&3))+.5)/16.+uA.z*.61803399),n2=fract((float((g.y-g.x)&3)+.5)*.25+uA.z*.38196601),vis=0.; // 4x4 pattern: the 4x4 blur cancels it exactly
  for(int s=0;s<SLICES;s++){ float ph=(float(s)+n1)*3.14159265/float(SLICES); vec2 om=vec2(cos(ph),sin(ph)); vec3 D=vec3(om,0.),oD=D-dot(D,V)*V,A=cross(D,V); vec3 pN=N-A*dot(N,A)/max(dot(A,A),1e-5); float pl=length(pN),cn=clamp(dot(pN,V)/max(pl,1e-4),0.,1.),n=sign(dot(oD,pN))*acos(cn); vec2 h=vec2(-1.);
    for(int k=0;k<2;k++) for(int i=0;i<STEPS;i++){ float q=(float(i)+n2)/float(STEPS); q=q*q*px+1.3; ivec2 c=ip+ivec2((k==0?om:-om)*q); if(c.x<0||c.y<0||c.x>=int(uRes.x)||c.y>=int(uRes.y)) break; vec3 S=vpos((vec2(c)+.5)/uRes,dAt(c))-P; float d=length(S),f=clamp(1.-(d/R)*(d/R),0.,1.); h[k]=max(h[k],mix(-1.,dot(S,V)/max(d,1e-4),f)); }
    float h1=n+max(-acos(clamp(h.y,-1.,1.))-n,-1.5707963),h0=n+min(acos(clamp(h.x,-1.,1.))-n,1.5707963),sn=sin(n); vis+=pl*.25*((cn+2.*h0*sn-cos(2.*h0-n))+(cn+2.*h1*sn-cos(2.*h1-n))); }
  vis=clamp(vis/float(SLICES),0.,1.); vis=mix(pow(vis,uA.y),1.,smoothstep(160.,320.,w)); o=vec4(vis,w,0.,1.); }`;
export const AO_BLUR = /* glsl */`uniform sampler2D tAO; void main(){ ivec2 p=ivec2(gl_FragCoord.xy),m=textureSize(tAO,0)-1; vec2 c=texelFetch(tAO,p,0).rg; vec2 gd; for(int k=0;k<2;k++){ ivec2 q=k==0?ivec2(1,0):ivec2(0,1); float a=texelFetch(tAO,clamp(p+q,ivec2(0),m),0).g-c.g,b=c.g-texelFetch(tAO,clamp(p-q,ivec2(0),m),0).g; gd[k]=abs(a)<abs(b)?a:b; } /* follow the surface slope: a grazing floor must get the whole 4x4 kernel or its pattern shows */ float s=0.,w=0.; for(int y=-2;y<2;y++) for(int x=-2;x<2;x++){ vec2 a=texelFetch(tAO,clamp(p+ivec2(x,y),ivec2(0),m),0).rg; float k=exp(-abs(a.g-c.g-dot(gd,vec2(x,y)))/(c.g*.02+.02)); s+=a.r*k; w+=k; } o=vec4(w>.01?s/w:c.r,c.g,0.,1.); }`;
/** AO on the indirect share + temporal resolve */
export const RESOLVE = DEPTH + /* glsl */`
uniform sampler2D tCol,tAO,tHist,tPrev; uniform mat4 uCamM,uPrevVP; uniform vec4 uJ; uniform vec3 uDC; uniform vec4 uK; // uJ: jitter px xy, history valid, -; uK: ao on, dt, -, -
float aoAt(vec2 uv,float w){ vec2 R=vec2(textureSize(tAO,0)),q=uv*R-.5; ivec2 b=ivec2(floor(q)),m=ivec2(R)-1; vec2 f=fract(q); float s=0.,k=0.; for(int i=0;i<4;i++){ ivec2 d=ivec2(i&1,i>>1); vec2 a=texelFetch(tAO,clamp(b+d,ivec2(0),m),0).rg; float g=(d.x==1?f.x:1.-f.x)*(d.y==1?f.y:1.-f.y)*exp(-abs(a.g-w)/(w*.03+.03))+1e-5; s+=a.r*g; k+=g; } return s/k; }
vec3 aoMul(vec4 c,float ao){ return c.rgb*(1.-(1.-clamp(c.a,0.,1.))*(1.-ao)); }
vec3 toY(vec3 c){ return vec3(.25*c.r+.5*c.g+.25*c.b,.5*c.r-.5*c.b,-.25*c.r+.5*c.g-.25*c.b); } vec3 toR(vec3 y){ float t=y.x-y.z; return vec3(t+y.y,y.x+y.z,t-y.y); }
vec3 tm(vec3 c){ return c/(1.+max(c.r,max(c.g,c.b))); } vec3 itm(vec3 c){ return c/max(1.-max(c.r,max(c.g,c.b)),1e-3); }
#ifdef TAA
vec3 hist(vec2 uv){ vec2 R=uRes,s=uv*R,c=floor(s-.5)+.5,f=s-c,w0=f*(-.5+f*(1.-.5*f)),w1=1.+f*f*(-2.5+1.5*f),w2=f*(.5+f*(2.-1.5*f)),w3=f*f*(-.5+.5*f),w12=w1+w2,p0=(c-1.)/R,p3=(c+2.)/R,p12=(c+w2/w12)/R;
  vec4 r=vec4(textureLod(tHist,vec2(p12.x,p0.y),0.).rgb,1.)*w12.x*w0.y+vec4(textureLod(tHist,vec2(p0.x,p12.y),0.).rgb,1.)*w0.x*w12.y+vec4(textureLod(tHist,p12,0.).rgb,1.)*w12.x*w12.y+vec4(textureLod(tHist,vec2(p3.x,p12.y),0.).rgb,1.)*w3.x*w12.y+vec4(textureLod(tHist,vec2(p12.x,p3.y),0.).rgb,1.)*w12.x*w3.y; return max(r.rgb/r.a,vec3(0.)); }
#endif
void main(){ ivec2 p=ivec2(gl_FragCoord.xy); float w=dAt(p),ao=uK.x>.5&&w<330.?aoAt(uv0,w):1.;
#ifndef TAA
  o=vec4(aoMul(texelFetch(tCol,p,0),ao),1.);
#else
  vec3 m1=vec3(0.),m2=vec3(0.),cs=vec3(0.); float cw=0.,wn=w; ivec2 M=ivec2(uRes)-1,bp=p;
  for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ ivec2 q=clamp(p+ivec2(x,y),ivec2(0),M); vec3 c=min(aoMul(texelFetch(tCol,q,0),ao),vec3(400.)); c=toY(tm(c)); m1+=c; m2+=c*c; vec2 d=vec2(x,y)-uJ.xy; float g=exp(-2.2*dot(d,d)); cs+=c*g; cw+=g; if((x==0)!=(y==0)||x*y!=0){ float dq=dAt(q); if(dq<wn){ wn=dq; bp=q; } } }
  vec3 cur=cs/cw; m1/=9.; m2/=9.; vec3 sd=sqrt(max(m2-m1*m1,vec3(0.)));
  vec2 buv=(vec2(bp)+.5)/uRes; vec3 rel=mat3(uCamM)*vpos(buv,wn); vec4 pc=uPrevVP*vec4(rel+uDC,1.); vec2 vel=(buv*2.-1.+uJ.xy*2./uRes)-pc.xy/pc.w; vec2 hu=uv0-vel*.5; float a=.07;
  if(uJ.z<.5||hu.x<0.||hu.y<0.||hu.x>1.||hu.y>1.||pc.w<=0.) a=1.;
  else { float pd=textureLod(tPrev,hu,0.).a; float spd=length(vel*uRes); vec3 h=toY(tm(hist(hu))); vec3 e=sd*mix(1.35,.9,clamp(spd*.05,0.,1.))+.002; vec3 dlt=h-m1; vec3 t=abs(dlt/e); float k=max(t.x,max(t.y,t.z)); if(k>1.) h=m1+dlt/k;
    if(pc.w>pd*1.04+.4&&w<5e4) a=.35; a=mix(a,.14,clamp(spd*.02,0.,1.)); a=clamp(a*(1.+.5*clamp(k-1.,0.,2.)),.05,1.); float wc=a/(1.+cur.x),wh=(1.-a)/(1.+h.x); cur=(cur*wc+h*wh)/(wc+wh); }
  o=vec4(itm(clamp(toR(cur),vec3(0.),vec3(.9975))),1.);
#endif
  if(!(o.r>=0.)||!(o.g>=0.)||!(o.b>=0.)) o.rgb=vec3(0.); }`;
export const HALF = DEPTH + /* glsl */`uniform sampler2D tCol; void main(){ ivec2 p=ivec2(gl_FragCoord.xy)*2; float w=min(min(dAt(p),dAt(p+ivec2(1,0))),min(dAt(p+ivec2(0,1)),dAt(p+ivec2(1,1)))); vec3 c=min(textureLod(tCol,uv0,0.).rgb,vec3(3000.)); if(!(c.r+c.g+c.b>=0.)) c=vec3(0.); /* not a number: would spread through the bloom */ o=vec4(c,min(w,6e4)); }`;
export const DOWN = /* glsl */`uniform sampler2D tCol; uniform float uFirst; float K(vec3 c){ return uFirst>.5?1./(1.+max(c.r,max(c.g,c.b))):1.; } 
void main(){ vec2 e=1./vec2(textureSize(tCol,0)); vec4 s=vec4(0.);
#define T(x,y,w) { vec3 c=textureLod(tCol,uv0+e*vec2(x,y),0.).rgb; float k=w*K(c); s+=vec4(c*k,k); }
T(0.,0.,.125) T(-1.,-1.,.125) T(1.,-1.,.125) T(-1.,1.,.125) T(1.,1.,.125) T(-2.,-2.,.03125) T(2.,-2.,.03125) T(-2.,2.,.03125) T(2.,2.,.03125) T(0.,-2.,.0625) T(0.,2.,.0625) T(-2.,0.,.0625) T(2.,0.,.0625)
o=vec4(s.rgb/s.a,1.); }`;
export const UP = /* glsl */`uniform sampler2D tLow,tCur; uniform float uW; void main(){ vec2 e=1./vec2(textureSize(tLow,0)); vec3 s=textureLod(tLow,uv0,0.).rgb*4.;
 s+=(textureLod(tLow,uv0+e*vec2(-1,0),0.).rgb+textureLod(tLow,uv0+e*vec2(1,0),0.).rgb+textureLod(tLow,uv0+e*vec2(0,-1),0.).rgb+textureLod(tLow,uv0+e*vec2(0,1),0.).rgb)*2.; s+=textureLod(tLow,uv0+e*vec2(-1,-1),0.).rgb+textureLod(tLow,uv0+e*vec2(1,-1),0.).rgb+textureLod(tLow,uv0+e*vec2(-1,1),0.).rgb+textureLod(tLow,uv0+e*vec2(1,1),0.).rgb;
 o=vec4(mix(textureLod(tCur,uv0,0.).rgb,s/16.,uW),1.); }`;
/** 1x1: r = adapted exposure. Log-average, centre / street weighted, highlights capped; partial adaptation around the sky module's exposure. */
export const EXPOSE = /* glsl */`uniform sampler2D tCol,tOld; uniform vec4 uE,uE2; // base exposure, key, min gain, max gain ; blend up, blend down, strength, -
void main(){ float s=0.,w=0.; for(int y=0;y<9;y++) for(int x=0;x<14;x++){ vec2 u=(vec2(x,y)+.5)/vec2(14.,9.),c=u*2.-1.; float l=dot(textureLod(tCol,u,0.).rgb,vec3(.2126,.7152,.0722)),k=(1.-.45*dot(c*vec2(.8,1.),c*vec2(.8,1.)))*mix(1.,.45,smoothstep(.5,1.,u.y)); s+=log2(clamp(l,1e-4,4.))*k; w+=k; }
 float a=exp2(s/w),g=clamp(pow(uE.y/a,uE2.z),uE.z,uE.w),t=uE.x*g,old=texelFetch(tOld,ivec2(0),0).r; if(!(old>0.)) old=t; o=vec4(mix(old,t,t<old?uE2.x:uE2.y),a,g,1.); }`;
export const SHAFTS = /* glsl */`uniform sampler2D tHalf; uniform vec4 uS; uniform float uN2,uAsp; float ign(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }
void main(){ vec2 d=uS.xy-uv0; float L=length(d*vec2(uAsp,1.)); d*=min(1.,.75/max(L,1e-4)); float j=ign(gl_FragCoord.xy+uN2*5.588); vec3 s=vec3(0.); for(int i=0;i<24;i++){ float t=(float(i)+j)/24.; vec2 u=uv0+d*t; vec4 c=textureLod(tHalf,u,0.); vec2 q=(u-uS.xy)*vec2(uAsp,1.); s+=c.a>5e4?min(c.rgb,vec3(6.))*exp(-dot(q,q)*14.)*(1.-t*.55):vec3(0.); } o=vec4(s/24.*uS.z,uS.w); }`; // uS.w: weight of this frame; the pass blends over its own last result, which turns the grain of the march into a smooth veil
export const DOF = DEPTH + /* glsl */`uniform sampler2D tCol; uniform vec4 uF; // focus m, coc scale px, max px, noise
float coc(float w){ return clamp(uF.y*(w-uF.x)/max(w,.05),-uF.z,uF.z); }
void main(){ float w=dAt(ivec2(gl_FragCoord.xy)),c0=coc(w),a=ign(gl_FragCoord.xy+uF.w)*6.2831853; vec4 s=vec4(texelFetch(tCol,ivec2(gl_FragCoord.xy),0).rgb,1.); float N=72.; for(int i=1;i<72;i++){ float r=sqrt(float(i)/N)*uF.z,t=float(i)*2.39996323+a; vec2 u=uv0+vec2(cos(t),sin(t))*r/uRes; float wi=dAt(ivec2(u*uRes)),ci=coc(wi),k=abs(ci); if(wi>w) k=min(k,abs(c0)*1.6); float m=smoothstep(r-1.,r+1.,k); vec3 c=textureLod(tCol,u,0.).rgb; m*=1./(1.+k*.15)+min(dot(c,vec3(.33)),8.)*.08; s+=vec4(c*m,m); } o=vec4(s.rgb/s.a,1.); }`;
export const MBLUR = DEPTH + /* glsl */`uniform sampler2D tCol; uniform mat4 uCamM,uPrevVP; uniform vec3 uDC; uniform float uMB; void main(){ float w=dAt(ivec2(gl_FragCoord.xy)); vec3 rel=mat3(uCamM)*vpos(uv0,w); vec4 pc=uPrevVP*vec4(rel+uDC,1.); vec2 v=(uv0-(pc.xy/pc.w*.5+.5))*uMB; float L=length(v*uRes); v*=min(1.,40./max(L,1e-3)); float j=ign(gl_FragCoord.xy)-.5; vec3 s=vec3(0.); for(int i=0;i<12;i++) s+=textureLod(tCol,uv0+v*((float(i)+.5+j)/12.-.5),0.).rgb; o=vec4(s/12.,1.); }`;
export const COMPOSITE = DEPTH + /* glsl */`
uniform sampler2D tCol,tBloom,tExp,tShaft,tAO; uniform vec4 uG0,uG1,uG2,uG3; uniform float uT; uniform int uDbg;
// uG0: exposure mul, bloom, vignette, grain   uG1: contrast, saturation, temperature, tint   uG2: sharpen, shafts, letterbox, chroma  uG3: lift, highlights, -, -
vec3 agx(vec3 c){
  const mat3 I2020=mat3(vec3(.6274,.0691,.0164),vec3(.3293,.9195,.0880),vec3(.0433,.0113,.8956)),O709=mat3(vec3(1.6605,-.1246,-.0182),vec3(-.5876,1.1329,-.1006),vec3(-.0728,-.0083,1.1187));
  const mat3 In=mat3(vec3(.856627153315983,.137318972929847,.11189821299995),vec3(.0951212405381588,.761241990602591,.0767994186031903),vec3(.0482516061458583,.101439036467562,.811302368396859));
  const mat3 Out=mat3(vec3(1.1271005818144368,-.1413297634984383,-.14132976349843826),vec3(-.11060664309660323,1.157823702216272,-.11060664309660294),vec3(-.016493938717834573,-.016493938717834257,1.2519364065950405));
  c=In*(I2020*c); c=clamp((log2(max(c,1e-10))+12.47393)/16.500009,0.,1.); vec3 x2=c*c,x4=x2*x2; c=15.5*x4*x2-40.14*x4*c+31.96*x4-6.868*x2*c+.4298*x2+.1191*c-.00232;
  // look: ASC CDL in display-log space
  c=clamp(c*uG3.y+uG3.x*(1.-c),0.,1.); { float k=uG1.x,p=uG3.z; c=mix(pow(c/p,vec3(k))*p,1.-pow((1.-c)/(1.-p),vec3(k))*(1.-p),step(p,c)); } // contrast about a pivot: mid greys stay put
  float l=dot(c,vec3(.2126,.7152,.0722)); c=max(l+(c-l)*uG1.y,0.);
  c=Out*c; c=O709*pow(max(c,0.),vec3(2.2)); return clamp(c,0.,1.); }
vec3 srgb(vec3 c){ return mix(c*12.92,1.055*pow(max(c,1e-5),vec3(1./2.4))-.055,step(.0031308,c)); }
void main(){ ivec2 p=ivec2(gl_FragCoord.xy); vec3 c=texelFetch(tCol,p,0).rgb; if(!(c.r+c.g+c.b>=0.)) c=vec3(0.);
#ifdef SHARP
  { ivec2 M=ivec2(uRes)-1; vec3 a=texelFetch(tCol,max(p-ivec2(1,0),0),0).rgb,b=texelFetch(tCol,min(p+ivec2(1,0),M),0).rgb,d=texelFetch(tCol,max(p-ivec2(0,1),0),0).rgb,e=texelFetch(tCol,min(p+ivec2(0,1),M),0).rgb; vec3 mn=min(c,min(min(a,b),min(d,e))),mx=max(c,max(max(a,b),max(d,e))); float k=uG2.x/(1.+2.*lum(mx-mn)/max(lum(c),.02)); c=clamp(c+(c-(a+b+d+e)*.25)*k,mn*.85,mx*1.15); }
#endif
  vec3 bl=textureLod(tBloom,uv0,0.).rgb; c=mix(c,bl,uG0.y);
#ifdef SHAFT
  c+=textureLod(tShaft,uv0,0.).rgb*uG2.y;
#endif
  float ex=texelFetch(tExp,ivec2(0),0).r*uG0.x; vec2 q=uv0*2.-1.; float r2=dot(q*vec2(1.,.8),q*vec2(1.,.8)); c*=ex*mix(1.,1./pow(1.+r2*.30,2.),uG0.z); c*=vec3(1.+uG1.z*.12,1.-uG1.w*.06,1.-uG1.z*.14);
  c=srgb(agx(c)); float g=ign(vec2(p)+fract(uT*7.13)*vec2(97.,61.))+ign(vec2(p.yx)+fract(uT*3.7)*vec2(41.,83.)+31.)-1.; float l=lum(c); c+=g*uG0.w*(.35+.65*(1.-l))*sqrt(max(l,.02))+g*.0035;
  if(uDbg>=20){ if(uDbg==20) c=vec3(textureLod(tAO,uv0,0.).r); if(uDbg==21) c=vec3(fract(log2(dAt(p)))); if(uDbg==22) c=srgb(bl*ex); if(uDbg==23) c=uv0.y<.05?vec3(uv0.x*4.<ex?1.:0.):c; if(uDbg==24) c=vec3(texelFetch(tCol,p,0).a); if(uDbg==25) c=srgb(clamp(texelFetch(tCol,p,0).rgb,0.,1.)); }
  else if(uDbg>0) c=clamp(texelFetch(tCol,p,0).rgb,0.,1.);
  if(abs(q.y)>uG2.z) c=vec3(0.); o=vec4(c,1.); }`;
export const FXAA = /* glsl */`uniform sampler2D tCol; float L(vec3 c){ return dot(c,vec3(.299,.587,.114)); }
void main(){ vec2 e=1./vec2(textureSize(tCol,0)); vec3 m=textureLod(tCol,uv0,0.).rgb; float M=L(m),a=L(textureLod(tCol,uv0+e*vec2(-1,-1),0.).rgb),b=L(textureLod(tCol,uv0+e*vec2(1,-1),0.).rgb),c=L(textureLod(tCol,uv0+e*vec2(-1,1),0.).rgb),d=L(textureLod(tCol,uv0+e*vec2(1,1),0.).rgb),mn=min(M,min(min(a,b),min(c,d))),mx=max(M,max(max(a,b),max(c,d)));
 if(mx-mn<max(.035,mx*.1)){ o=vec4(m,1.); return; } vec2 g=vec2(-((a+b)-(c+d)),(a+c)-(b+d)); float r=max((a+b+c+d)*.03125,.0078),k=1./(min(abs(g.x),abs(g.y))+r); g=clamp(g*k,-8.,8.)*e; vec3 A=.5*(textureLod(tCol,uv0+g*(1./3.-.5),0.).rgb+textureLod(tCol,uv0+g*(2./3.-.5),0.).rgb),B=A*.5+.25*(textureLod(tCol,uv0-g*.5,0.).rgb+textureLod(tCol,uv0+g*.5,0.).rgb); float l=L(B); o=vec4(l<mn||l>mx?A:B,1.); }`;
export const COPY = /* glsl */`uniform sampler2D tCol; void main(){ o=textureLod(tCol,uv0,0.); }`;
/** Enlarges the finished picture along its edges: 12 points around, weighted by a narrow window that is turned along the local edge and stretched on it (the method AMD published as FSR 1 EASU). Where the 4 nearest points are alike, most of a flat-coloured scene, plain blending gives the same and is done after 4 reads. */
export const ENLARGE = /* glsl */`uniform sampler2D tCol; float L(vec3 c){ return c.g+.5*(c.r+c.b); }
void edge(inout vec2 dir,inout float len,float w,float a,float b,float c,float d,float e){ float x=max(abs(d-c),abs(c-b)),y=max(abs(e-c),abs(c-a)); vec2 g=vec2(d-b,e-a); dir+=g*w; x=clamp(abs(g.x)/max(x,1e-5),0.,1.); y=clamp(abs(g.y)/max(y,1e-5),0.,1.); len+=(x*x+y*y)*w; }
void main(){ ivec2 M=textureSize(tCol,0)-1; vec2 p=uv0*vec2(M+1)-.5,fl=floor(p); ivec2 q=ivec2(fl); p-=fl;
#define T(x,y) texelFetch(tCol,clamp(q+ivec2(x,y),ivec2(0),M),0).rgb
  vec3 f=T(0,0),g=T(1,0),j=T(0,1),k=T(1,1),mn=min(min(f,g),min(j,k)),mx=max(max(f,g),max(j,k)),df=mx-mn; if(max(df.r,max(df.g,df.b))<.013){ o=vec4(mix(mix(f,g,p.x),mix(j,k,p.x),p.y),1.); return; }
  vec3 b=T(0,-1),c=T(1,-1),e=T(-1,0),h=T(2,0),i=T(-1,1),l=T(2,1),n=T(0,2),r=T(1,2); float F=L(f),G=L(g),J=L(j),K=L(k); vec2 dir=vec2(0.); float len=0.;
  edge(dir,len,(1.-p.x)*(1.-p.y),L(b),L(e),F,G,J); edge(dir,len,p.x*(1.-p.y),L(c),F,G,L(h),K); edge(dir,len,(1.-p.x)*p.y,F,L(i),J,K,L(n)); edge(dir,len,p.x*p.y,G,J,K,L(l),L(r));
  float d2=dot(dir,dir); dir=d2<3e-5?vec2(1.,0.):dir*inversesqrt(d2); len*=.5; len*=len; vec2 s=vec2(1.+(1./max(abs(dir.x),abs(dir.y))-1.)*len,1.-.5*len); float lob=.5-.29*len,clp=1./lob; vec3 C=vec3(0.); float W=0.;
#define A(ax,ay,col) { vec2 v=vec2(ax,ay)-p; v=vec2(dot(v,dir),dot(v,vec2(-dir.y,dir.x)))*s; float d=min(dot(v,v),clp),u=.4*d-1.,t=lob*d-1.; u=(1.5625*u*u-.5625)*t*t; C+=col*u; W+=u; }
  A(0.,-1.,b) A(1.,-1.,c) A(-1.,0.,e) A(0.,0.,f) A(1.,0.,g) A(2.,0.,h) A(-1.,1.,i) A(0.,1.,j) A(1.,1.,k) A(2.,1.,l) A(0.,2.,n) A(1.,2.,r) o=vec4(clamp(C/W,mn,mx),1.); }`;
