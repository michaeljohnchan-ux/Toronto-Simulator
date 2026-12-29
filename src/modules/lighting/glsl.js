// GLSL of the material patch. Assembled per material from its register() options. All names start with ts / uTs so they never clash with other modules' code.
import { N_TS } from './shared.js';
import { GRID, LROWS } from './lights.js';
export const HEAD = /* glsl */`
#ifndef TS_HEAD
#define TS_HEAD
uniform highp vec4 uTs[${N_TS}];
float tsH(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float tsNoise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(tsH(i),tsH(i+vec2(1,0)),f.x),mix(tsH(i+vec2(0,1)),tsH(i+vec2(1,1)),f.x),f.y); }
float tsIgn(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }
#endif
`;
/** used until / unless the sky module supplies its own integrated haze */
export const FOG_FALLBACK = HEAD + /* glsl */`
#ifndef TS_FOG
#define TS_FOG
vec3 tsFogT(vec3 cam,vec3 w){ float d=distance(cam,w),a=max(cam.y,-20.)*uTs[28].y,b=(max(w.y,-20.)-max(cam.y,-20.))*uTs[28].y; float k=exp(-a)*(abs(b)<1e-3?1.-.5*b:(1.-exp(-b))/b); return exp(-(vec3(3.2e-6,7.5e-6,18e-6)+uTs[28].x)*d*k); }
vec3 tsFogC(vec3 dir){ float c=.5+.5*dot(normalize(dir.xz+1e-5),normalize(uTs[0].xz+1e-5)); c*=c; return mix(vec3(.62,.72,.85),vec3(1.,.93,.82),c*c)*mix(.75,.02,uTs[1].w); }
vec3 tsFog(vec3 c,vec3 w){ vec3 T=tsFogT(cameraPosition,w); return c*T+tsFogC(w-cameraPosition)*(1.-T); }
#endif
`;
export const fogFromSky = (glsl) => HEAD + glsl + /* glsl */`
#ifndef TS_FOG
#define TS_FOG
vec3 tsFogT(vec3 cam,vec3 w){ return skyFogTransmittance(cam,w); }
vec3 tsFog(vec3 c,vec3 w){ return skyApplyFog(c,w,cameraPosition); }
#endif
`;
export const SHADOW = (t) => /* glsl */`
uniform highp sampler2DShadow uTsShadow;
#ifdef USE_REVERSED_DEPTH_BUFFER
#define TS_NEARER(z,d) ((z)+(d))
#else
#define TS_NEARER(z,d) ((z)-(d))
#endif
float tsTap(vec2 q,float z,vec4 c,vec2 sc){ q=clamp(q,vec2(uTs[21].w*1.5),vec2(1.-uTs[21].w*1.5)); return textureLod(uTsShadow,vec3(c.xy+q*sc,z),0.); }
vec2 tsDisc(int i,float n,float ph){ float r=sqrt((float(i)+.5)/n),a=float(i)*2.39996323+ph; return vec2(cos(a),sin(a))*r; }
// 1 = lit. p: position relative to uTs[21].xyz, n: world geometric normal
float tsShadow(vec3 p,vec3 n,out int casc){
  int nc=int(uTs[29].x); float tn=step(.5,uTs[4].y),ph=mix(.4,tsIgn(gl_FragCoord.xy+uTs[4].y*5.588238)*6.2831853,tn),dith=mix(.5,tsIgn(gl_FragCoord.yx+uTs[4].y*3.11),tn); /* noise only where temporal AA averages it away */ casc=nc; vec3 q=vec3(0.); vec4 c=vec4(0.); float ndl=clamp(dot(n,uTs[0].xyz),0.,1.),sl=sqrt(1.-ndl*ndl),m=9.;
  for(int i=0;i<4;i++){ if(i>=nc) break; int k=5+i*4; vec4 h=vec4(p,1.); q=vec3(dot(uTs[k],h),dot(uTs[k+1],h),dot(uTs[k+2],h)); vec2 e=abs(q.xy*2.-1.); m=max(e.x,e.y); if(m<.97-.11*dith){ casc=i; break; } }
  if(casc>=nc) return -1.;
  int k=5+casc*4; c=uTs[k+3]; float tx=c.w,iz=1./uTs[29].z; vec2 sc=vec2(nc>1?.5:1.,nc>2?.5:1.); float px=uTs[21].w;
  vec4 h=vec4(p+n*tx*(.7+${t > 1 ? '2.2' : '1.8'}*sl),1.); q=vec3(dot(uTs[k],h),dot(uTs[k+1],h),dot(uTs[k+2],h)); float z=TS_NEARER(q.z,tx*(.6+.6*sl)*iz);
${t < 1 ? `  float s=0.; for(int i=0;i<4;i++) s+=tsTap(q.xy+tsDisc(i,4.,ph)*px*1.5,z,c,sc); return s*.25;`
    : t < 2 ? `  float s=0.; for(int i=0;i<8;i++) s+=tsTap(q.xy+tsDisc(i,8.,ph)*px*(casc==0?2.6:1.6),z,c,sc); return s*.125;`
      : `  // contact hardening: how far away are the blockers? (depth-offset compares, no raw depth fetches)
  float pen=uTs[29].y,rs=clamp(150.*pen/tx,2.,18.),a0=0.; for(int i=0;i<6;i++) a0+=tsTap(q.xy+tsDisc(i,6.,ph)*px*rs,TS_NEARER(z,rs*tx*sl*.35*iz),c,sc); a0/=6.;
  float r=1.35; if(a0<.002&&tsTap(q.xy,z,c,sc)<.01) return 0.;
  if(a0>.999&&tsTap(q.xy,z,c,sc)>.99) return 1.; // no blocker anywhere near
  if(a0<.999){ float a1=0.,a2=0.; for(int i=0;i<5;i++){ vec2 u=q.xy+tsDisc(i,5.,ph+1.)*px*rs; a1+=tsTap(u,TS_NEARER(z,9.*iz),c,sc); a2+=tsTap(u,TS_NEARER(z,45.*iz),c,sc); }
    float b=max(1.-a0,.05),f1=clamp((1.-a1*.2)/b,0.,1.),f2=clamp((1.-a2*.2)/b,0.,1.),d=mix(mix(2.,22.,f1),110.,f2); r=clamp(d*pen/tx,1.35,18.); }
  float s=0.; vec3 g=vec3(0.); z=TS_NEARER(z,max(0.,r-1.5)*tx*sl*.55*iz); for(int i=0;i<10;i++) s+=tsTap(q.xy+tsDisc(i,10.,ph)*px*r,z,c,sc); return s*.1;`}
}
`;
/** city field: coarse real-height map around the camera -> sky visibility per quadrant, far sun shadows, lamp glow */
export const FIELD = /* glsl */`
uniform highp sampler2D uTsField;
struct TsField{ vec4 v; vec4 i; vec2 lamp; float w; };
// atlas: 2 levels side by side, rows: 0 sky visibility E,W,S,N  1 ground y, mean occluder height, sun shadow top y, canopy / deck  2 lamp glow warm, neutral
vec4 tsFs(vec2 q,float lv,float row){ q=clamp(q,vec2(.004),vec2(.996)); return textureLod(uTsField,vec2((q.x+lv)*.5,(q.y+row)/3.),0.); }
TsField tsFieldAt(vec2 xz,bool lamps){ TsField f; vec2 a=(xz-uTs[23].xy)*uTs[23].z,b=(xz-uTs[24].xy)*uTs[24].z,e=min(a,1.-a),g=min(b,1.-b); float w0=smoothstep(.0,.08,min(e.x,e.y)); f.w=smoothstep(0.,.06,min(g.x,g.y))*uTs[4].w;
  f.v=vec4(1.); f.i=vec4(0.,1.,-1e3,0.); f.lamp=vec2(0.); if(f.w<=0.) return f;
  if(w0<1.){ f.v=tsFs(b,1.,0.); f.i=tsFs(b,1.,1.); if(lamps) f.lamp=tsFs(b,1.,2.).xy; }
  if(w0>0.){ f.v=mix(f.v,tsFs(a,0.,0.),w0); f.i=mix(f.i,tsFs(a,0.,1.),w0); if(lamps) f.lamp=mix(f.lamp,tsFs(a,0.,2.).xy,w0); }
  return f; }
vec4 tsVisAt(TsField f,float y){ float k=clamp(1.-(y-f.i.x)/max(f.i.y,1.),0.,1.); return 1./(1.+k*k*(1./max(f.v,vec4(.004))-1.)); }
`;
export const LOCAL = /* glsl */`
uniform highp sampler2D uTsLights;
`;
/** loops over the cell's lights; needs RE_Direct and its locals, so it is pasted into main() */
export const LOCAL_MAIN = /* glsl */`
#if defined( RE_Direct )
if(uTs[22].w>.5){ vec3 tsP=tsW-uTs[21].xyz; vec2 tsG=(tsP.xz-uTs[22].xy)*uTs[22].z; if(min(tsG.x,tsG.y)>=0.&&max(tsG.x,tsG.y)<${GRID}.){
  vec4 tsC=texelFetch(uTsLights,ivec2(int(tsG.x),${LROWS}+int(tsG.y)),0);
  for(int k=0;k<8;k++){ float v=k<2?tsC.x:k<4?tsC.y:k<6?tsC.z:tsC.w; float hi=floor(v/512.); int id=int((k&1)==0?v-hi*512.:hi)-1; if(id<0) break;
    ivec2 at=ivec2(id&${GRID - 1},(id/${GRID})*3); vec4 a=texelFetch(uTsLights,at,0); vec3 l=a.xyz-tsP; float d2=dot(l,l),w=d2/(a.w*a.w); if(w>=1.) continue;
    vec4 b=texelFetch(uTsLights,at+ivec2(0,1),0); l*=inversesqrt(max(d2,1e-6)); w=1.-w*w; float t=w*w/max(d2,.04);
    if(b.w>0.){ vec4 s=texelFetch(uTsLights,at+ivec2(0,2),0); float c=clamp((-dot(l,s.xyz)-s.w)*b.w,0.,1.); t*=c*c*(3.-2.*c); }
    if(t<=0.) continue; directLight.visible=true; directLight.direction=normalize((viewMatrix*vec4(l,0.)).xyz); directLight.color=b.rgb*t; tsLocalSum+=b.rgb*t;
    RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight ); } } }
#endif
`;
export const SSR = (steps) => /* glsl */`
uniform highp sampler2D uTsPrev;
// screen-space reflection against last frame's half-size colour + linear depth. dir: world. returns rgb, confidence
vec4 tsSsr(vec3 rel,vec3 dir,float rough){
  mat4 M=mat4(uTs[30],uTs[31],uTs[32],uTs[33]); rel+=uTs[35].xyz; float s=.12+.012*length(rel),j=tsIgn(gl_FragCoord.xy+uTs[4].y*5.588238); vec4 p0=M*vec4(rel,1.),pd=M*vec4(dir,0.); float t=s*(.6+j),pt=0.; vec2 uv=vec2(0.); bool hit=false; vec2 R=uTs[34].xy;
  for(int i=0;i<${steps};i++){ vec4 q=p0+pd*t; if(q.w<.05) break; uv=q.xy/q.w*.5+.5; if(uv.x<0.||uv.x>1.||uv.y<0.||uv.y>1.) break; float d=texelFetch(uTsPrev,ivec2(uv*R),0).a,dz=q.w-d; if(dz>0.&&dz<max((t-pt)*1.4*abs(pd.w)+.15,.02*q.w)){ hit=true; break; } pt=t; t+=s; s*=1.32; }
  if(!hit) return vec4(0.);
  for(int i=0;i<5;i++){ float m=.5*(pt+t); vec4 q=p0+pd*m; vec2 u=q.xy/q.w*.5+.5; if(q.w>texelFetch(uTsPrev,ivec2(u*R),0).a){ t=m; uv=u; } else pt=m; }
  vec4 c=textureLod(uTsPrev,uv,0.); if(c.a>5e4) return vec4(0.); vec2 e=min(uv,1.-uv); return vec4(c.rgb,smoothstep(0.,.08,min(e.x,e.y))*(1.-smoothstep(.22,.4,rough))); }
`;
/** rain and snow. Works on diffuseColor, roughnessFactor / metalnessFactor (when they exist) and normal. */
export const WEATHER = (wet, snow, std, fieldOn) => /* glsl */`
float tsWetA=0.,tsPud=0.,tsSnowA=0.; {
  float wt=uTs[2].x*${wet.toFixed(3)},sn=uTs[2].y*${snow.toFixed(3)}; if(wt+sn>.002){
  float up=tsNg.y,dist=length(tsRel); vec2 xz=tsW.xz; float dry=${fieldOn ? 'tsF.i.w>1.5&&tsW.y<tsF.i.x+tsF.i.w-.6&&tsF.w>.5?smoothstep(1.5,3.5,tsF.i.w):0.' : '0.'}; wt*=1.-dry*.93; sn*=1.-dry*.96;
  float big=tsNoise(xz*.16)*.65+tsNoise(xz*.71+7.)*.35;
  ${std ? 'float por=clamp((roughnessFactor-.35)*2.,0.,1.)*(1.-metalnessFactor);' : 'float por=1.;'}
  if(wt>.002){ float wall=1.-smoothstep(.15,.7,abs(up)); vec2 wx=vec2(dot(tsW.xz,vec2(tsNg.z,-tsNg.x)),tsW.y); float streak=smoothstep(.35,.75,tsNoise(vec2(wx.x*2.3,wx.y*.09))*.6+tsNoise(vec2(wx.x*7.,wx.y*.3+3.))*.4);
    tsWetA=wt*mix(smoothstep(-.3,.1,up),.25+.6*streak,wall); tsPud=wt*wt*smoothstep(.9935,.9992,up)*smoothstep(.60,.70,big+.1*wt);
    diffuseColor.rgb*=mix(1.,mix(.86,.48,por),tsWetA); diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(.62,.60,.56),tsPud);
    ${std ? 'roughnessFactor=mix(roughnessFactor,mix(roughnessFactor*.75,.2+.16*big,por),tsWetA*.9); roughnessFactor=mix(roughnessFactor,.03,tsPud);' : ''}
    if(tsPud>.01){ vec3 nw=vec3(0.,1.,0.); float rn=uTs[2].z; if(rn>.02&&dist<45.){ float fade=1.-smoothstep(20.,45.,dist); for(int l=0;l<2;l++){ vec2 g=xz*(l==0?3.1:4.7)+float(l)*17.3,c=floor(g),f=fract(g)-.5; float h=tsH(c),ti=fract(uTs[2].w*1.7+h),r=length(f+(vec2(tsH(c+3.),tsH(c+9.))-.5)*.5); float w=sin((r-ti*.5)*48.)*smoothstep(.09,0.,abs(r-ti*.5))*(1.-ti)*step(h*.7,rn); nw.xz+=normalize(f+1e-4)*w*.22*fade; } }
      nw.xz+=(vec2(tsNoise(xz*1.7+uTs[36].xy*uTs[2].w*.25),tsNoise(xz*1.7+41.-uTs[36].yx*uTs[2].w*.21))-.5)*.014*(1.+rn); normal=normalize(mix(normal,normalize((viewMatrix*vec4(nw,0.)).xyz),tsPud)); }
    else if(tsWetA>.01) normal=normalize(mix(normal,nonPerturbedNormal,tsWetA*.45*por)); }
  if(sn>.002){ float fine=tsNoise(xz*3.7)*.5+tsNoise(xz*13.)*.3+tsNoise(vec2(tsW.x+tsW.y*.7,tsW.z-tsW.y*.6)*1.3)*.2; tsSnowA=smoothstep(mix(1.02,.34,sn),mix(1.12,.72,sn),up+(fine-.5)*.42+(big-.5)*.2);
    float sp=0.; if(dist<14.){ vec2 g=floor(xz*140.); sp=step(.988,tsH(g))*(1.-smoothstep(5.,14.,dist)); }
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.80,.83,.87)*(.93+.12*fine),tsSnowA); ${std ? 'roughnessFactor=mix(roughnessFactor,mix(.78,.16,sp),tsSnowA); metalnessFactor*=1.-tsSnowA;' : ''}
    if(tsSnowA>.01){ vec2 e=vec2(.06,0.); float b0=tsNoise(xz*3.7); vec3 ns=normalize(tsNg+vec3(b0-tsNoise((xz+e)*3.7),0.,b0-tsNoise((xz+e.yx)*3.7))*.5+sp*(vec3(tsH(xz*91.),.5,tsH(xz*77.))-.5)); normal=normalize(mix(normal,normalize((viewMatrix*vec4(ns,0.)).xyz),tsSnowA*(1.-smoothstep(30.,120.,dist)*.6))); } }
  } }
`;
