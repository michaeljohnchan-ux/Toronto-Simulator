// Shared kit for the Union / Old Town landmarks (ignored by the loader). Classical masonry, windows, mouldings, roofs, lettering.
//  * Models live in a STREET-ALIGNED frame: u east along Front/King St, v south, y up from the landmark base. frame() maps it to the world.
//  * Kit extends MeshBuilder. face(L,R,fn) opens a facade frame: x to the viewer's right, y up, z out of the wall (L,R = [u,v] corners as seen from outside).
//  * All windows of a landmark are one draw call (winMat): each quad carries its own size, muntins, sash, arch and random room.
import * as THREE from 'three';
import { MeshBuilder } from '../core/meshbuilder.js';

export const GRID = -17.45;                                      // degrees: Old Town street grid
export function frame(cx, cz, deg = GRID) {
  const r = deg * Math.PI / 180, c = Math.cos(r), s = Math.sin(r), w = (u, v) => [cx + u * c - v * s, cz + u * s + v * c];
  return { cx, cz, rot: -r, w, poly: (p) => p.map(q => w(q[0], q[1])), rect: (u0, v0, u1, v1) => [w(u0, v0), w(u1, v0), w(u1, v1), w(u0, v1)],
    loc: (x, z) => [(x - cx) * c + (z - cz) * s, -(x - cx) * s + (z - cz) * c] };
}
export const rng = (seed) => { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const cache = new Map();

/* ------------------------------------------------------------------ surfaces */
const HASH = `float oh(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float on(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(oh(i),oh(i+vec2(1,0)),f.x),mix(oh(i+vec2(0,1)),oh(i+vec2(1,1)),f.x),f.y);}
float ofb(vec2 p){return on(p)*.5+on(p*2.13+7.1)*.27+on(p*4.31+3.7)*.15+on(p*9.1)*.08;}`;
const MODES = {
  ashlar: `float rw=floor(q.y/uB.y); float ox=mod(rw,2.)*.5*uB.x; cid=vec2(floor((q.x+ox)/uB.x),rw); cf=vec2(mod(q.x+ox,uB.x),q.y-rw*uB.y); csz=uB.xy;`,
  brick: `float rw=floor(q.y/uB.y); float hd=step(4.5,mod(rw,6.)); float bw=mix(uB.x,uB.x*.5,hd); float ox=mod(rw,2.)*.5*bw; cid=vec2(floor((q.x+ox)/bw)+hd*91.,rw); cf=vec2(mod(q.x+ox,bw),q.y-rw*uB.y); csz=vec2(bw,uB.y);`,
  seam: `cid=vec2(floor(q.x/uB.x),floor(q.y/uB.y+oh(vec2(floor(q.x/uB.x),3.)))); cf=vec2(mod(q.x,uB.x),50.); csz=vec2(uB.x,100.);`,
  slate: `float rw=floor(q.y/uB.y); float ox=mod(rw,2.)*.5*uB.x; cid=vec2(floor((q.x+ox)/uB.x),rw); cf=vec2(mod(q.x+ox,uB.x),q.y-rw*uB.y); csz=uB.xy;`,
  check: `cid=floor(q/uB.xy); cf=q-cid*uB.xy; csz=uB.xy;`,
  tex: `cid=vec2(0.); cf=vec2(9.); csz=vec2(18.);`,          // photoscan with its own courses, tinted
  plain: `cid=vec2(0.); cf=vec2(9.); csz=vec2(18.);`,
};
/** Procedural masonry / roofing over a pbr set, metric UVs. o: {mode, pbr, scale, tint, tint2, bw, bh, joint (m), jointCol, vary, macro, streak, bump, rough, metal, normal,
 *  flood:{color,int,y0,h,step} (night wash up the wall), glow, bake: GLSL body of `vec3 bake(vec3 p, vec3 n)` = baked interior light (kills sky light), ibl, env, side} */
export function surf(ctx, o) {
  const key = JSON.stringify(o); if (cache.has(key)) return cache.get(key);
  o = { mode: 'ashlar', pbr: 'limestone', scale: 3, tint: 0xffffff, bw: 1.2, bh: 0.6, joint: 0.005, jointCol: 0x8a8274, vary: 0.1, macro: 0.16, streak: 0.12, bump: 0.6, rough: 0.9, metal: 0, normal: 0.6, texAmt: 0.5, ibl: 1, ...o };
  const set = ctx.assets.pbr(o.pbr), m = new THREE.MeshStandardMaterial({ ...set, color: 0xffffff, roughness: 1, metalness: 1, side: o.side ?? THREE.FrontSide }); m.normalScale.setScalar(o.normal); m.defines = { USE_UV: '' }; m.name = 'ot-' + o.mode;
  if (o.offset) { m.polygonOffset = true; m.polygonOffsetFactor = -o.offset; m.polygonOffsetUnits = -o.offset; }
  const col = (c) => ({ value: new THREE.Color(c) }), F = o.flood, U = { uB: { value: new THREE.Vector4(o.bw, o.bh, o.joint, o.vary) }, uM: { value: new THREE.Vector4(o.macro, o.streak, o.bump, o.texAmt) }, uR: { value: new THREE.Vector4(o.rough, o.metal, o.ibl, 0) }, uTint: col(o.tint), uTint2: col(o.tint2 ?? o.tint), uJoint: col(o.jointCol),
    uNight: ctx.env.uniforms.uNight, uSkyC: ctx.env.uniforms.uSkyColor, uFl: { value: new THREE.Vector4(F?.int ?? 0, F?.y0 ?? 0, F?.h ?? 12, F?.step ?? 0) }, uFc: col(F?.color ?? 0xffd9a8) };
  const s1 = (1 / o.scale).toFixed(5);
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vOp; varying vec3 vOn;').replace('#include <uv_vertex>', `#include <uv_vertex>\nvMapUv*=${s1}; vNormalMapUv*=${s1}; vRoughnessMapUv*=${s1}; vMetalnessMapUv*=${s1}; vAoMapUv*=${s1};`).replace('#include <begin_vertex>', '#include <begin_vertex>\nvOp=position; vOn=normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vOp; varying vec3 vOn; uniform vec4 uB,uM,uR,uFl; uniform vec3 uTint,uTint2,uJoint,uFc,uSkyC; uniform float uNight; vec2 oG; float oJ;
${HASH}
${o.bake ? `vec3 bake(vec3 p,vec3 n){${o.bake}}` : ''}`)
      .replace('#include <map_fragment>', `vec2 q=vUv,cid,cf,csz; ${MODES[o.mode]}
vec3 tx=texture2D(map,vMapUv).rgb; float tl=dot(tx,vec3(.33))/max(.05,dot(textureLod(map,vec2(.5),9.).rgb,vec3(.33)));
vec2 fw=fwidth(q)+1e-6; float px=max(fw.x,fw.y); vec2 ed=min(cf,csz-cf); float jw=uB.z*.5;
vec2 jc=clamp((vec2(jw)+px*.5-ed)/px,0.,1.)*min(vec2(1.),2.*jw/vec2(px)); oJ=max(jc.x,jc.y);
float cr=oh(cid+.5), fd=clamp(csz.y/px*.5-.5,0.,1.); vec3 bc=mix(uTint,uTint2,mix(.5,cr,fd)); bc*=1.+uB.w*(oh(cid*1.7+9.)-.5)*2.*fd;
${o.mode === 'tex' ? `bc=mix(vec3(dot(tx,vec3(.3,.55,.15))),tx,${(o.sat ?? 1).toFixed(2)})*${(o.gain ?? 1).toFixed(2)}*mix(uTint,uTint2,on(vec2(vOp.x+vOp.z*.73,vOp.y)*.07));` : 'bc*=mix(1.,tl,uM.w);'} ${o.mode === 'slate' ? 'bc*=mix(1.,.72+.28*smoothstep(0.,.05,csz.y-cf.y),fd);' : ''}
vec2 mp=vec2(vOp.x+vOp.z*.73,vOp.y); float mc=ofb(mp*.13+vOp.zx*.05); bc*=1.+uM.x*(mc-.5)*2.;
float up=smoothstep(.6,.2,abs(vOn.y)); float st=ofb(vec2(mp.x*.9,vOp.y*.06)); bc*=1.-uM.y*up*smoothstep(.45,.8,st); bc*=1.-.22*up*uM.y*8.*smoothstep(1.4,.0,vOp.y)*.5;
${o.mode === 'check' ? 'bc=mix(uTint,uTint2,mix(.5,mod(cid.x+cid.y,2.),fd))*(1.+uB.w*(cr-.5)*fd)*mix(1.,tl,uM.w);' : ''}
diffuseColor.rgb=mix(bc,uJoint,oJ*${o.mode === 'seam' ? '.0' : '.85'});
oG=vec2(0.); float nb=clamp(uB.z*3./px-.4,0.,1.); float jr=max(uB.z*1.6,px); oG.x=(cf.x<csz.x*.5?1.:-1.)*smoothstep(jr,0.,ed.x)*uM.z*nb; oG.y=(cf.y<csz.y*.5?1.:-1.)*smoothstep(jr,0.,ed.y)*uM.z*nb;
${o.mode === 'seam' ? 'diffuseColor.rgb*=1.-.35*smoothstep(.05,.0,ed.x-px*.5)*clamp(.08/px,0.,1.);' : ''}`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=clamp(uR.x*mix(.88,1.12,texture2D(roughnessMap,vRoughnessMapUv).g)+oJ*.1,.03,1.);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor=uR.y;')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal=normalize(normal+tbn[0]*oG.x*-1.+tbn[1]*oG.y*-1.);')
      .replace('#include <emissivemap_fragment>', `{float fl=uFl.x*uNight*step(uFl.y-.01,vOp.y)*exp(-max(0.,vOp.y-uFl.y)/uFl.z)*max(0.,.75-vOn.y);
if(uFl.w>0.){float c=.5+.5*cos(6.2832*vUv.x/uFl.w);fl*=mix(.45,1.,pow(c,2.));} totalEmissiveRadiance+=diffuseColor.rgb*uFc*fl;}
${o.glow ? `totalEmissiveRadiance+=diffuseColor.rgb*${(+o.glow).toFixed(3)};` : ''}${o.bake ? 'totalEmissiveRadiance+=diffuseColor.rgb*bake(vOp,vOn);' : ''}`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n${o.ibl !== 1 ? 'reflectedLight.indirectDiffuse*=uR.z; reflectedLight.indirectSpecular*=uR.z;' : ''}`);
  };
  m.customProgramCacheKey = () => 'ots' + key; ctx.materials.register(m, o.bake ? { wet: false, snow: false, ...(o.reg || {}) } : { ...(o.reg || {}) }); cache.set(key, m); return m;
}
/** Named finishes used across Old Town so that neighbouring landmarks share materials. */
export const S = {
  limestone: { mode: 'tex', pbr: 'limestone', tint: 0xfaf1e2, tint2: 0xeee3d0, normal: 0.8, macro: 0.13, streak: 0.16 },
  limestoneTrim: { mode: 'plain', pbr: 'concrete', scale: 4, tint: 0xc4b79f, tint2: 0xb8ab93, macro: 0.13, streak: 0.12, texAmt: 0.2, normal: 0.25 },
  sandstoneTrim: { mode: 'plain', pbr: 'concrete', scale: 4, tint: 0xa58a68, macro: 0.2, streak: 0.2, texAmt: 0.4, normal: 0.4 },
  brickRed: { mode: 'tex', pbr: 'brick_red', scale: 2, sat: 0.8, gain: 1.45, tint: 0xe0c8bc, tint2: 0xc4aca2, normal: 1, macro: 0.2, streak: 0.2 },
  brickBuff: { mode: 'tex', pbr: 'brick_buff', scale: 2, sat: 0.62, gain: 1.12, tint: 0xf4e8d8, tint2: 0xd8ccb8, normal: 1, macro: 0.24, streak: 0.25 },
  copper: { mode: 'seam', pbr: 'roof_copper', tint: 0x7f9f90, tint2: 0x6f8f80, bw: 0.55, bh: 2.4, joint: 0.03, vary: 0.05, macro: 0.2, streak: 0.12, bump: 0.7, rough: 0.72, metal: 0.05, texAmt: 0.35 },
  lead: { mode: 'plain', pbr: 'roof_tar', tint: 0x6d7072, macro: 0.2, streak: 0, texAmt: 0.5, rough: 0.8 },
  gravel: { mode: 'plain', pbr: 'roof_gravel', tint: 0x8b8880, macro: 0.25, streak: 0, texAmt: 0.9, rough: 0.95 },
  iron: { mode: 'plain', pbr: 'metal_panel', tint: 0x23272a, macro: 0.05, streak: 0, texAmt: 0.2, rough: 0.5, metal: 0.5 },
};

/* ------------------------------------------------------------------ windows */
/** kinds: 0 room, 1 shop/lobby (always lit), 2 leaded church glass, 3 skylight / frosted, 4 panelled door (no glass), 5 seen from INSIDE (daylight behind), 6 louvre, 7 dark (unlit), 8 solid colour in cols x rows lumps (sash = self-light), see cbox() */
export function winMat(ctx, { lit = 0.35, warm = 0xffd3a0 } = {}) {
  const key = 'win' + lit + warm; if (cache.has(key)) return cache.get(key);
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0 }); m.defines = { USE_UV: '' }; m.name = 'ot-win'; m.polygonOffset = true; m.polygonOffsetFactor = -1; m.polygonOffsetUnits = -2;
  const U = { uLit: { value: lit }, uWarm: { value: new THREE.Color(warm) }, uNight: ctx.env.uniforms.uNight, uSkyC: ctx.env.uniforms.uSkyColor, uHorC: ctx.env.uniforms.uHorizonColor };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aW,aP; attribute vec3 aC; varying vec4 vW,vP; varying vec3 vC,vV;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvW=aW;vP=aP;vC=aC;{vec3 N=normalize(mat3(modelMatrix)*normal);vec3 T=normalize(cross(abs(N.y)>.95?vec3(0.,0.,-1.):vec3(0.,1.,0.),N)),B=cross(N,T);vec3 V=(modelMatrix*vec4(position,1.)).xyz-cameraPosition;vV=vec3(dot(V,T),dot(V,B),-dot(V,N));}`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying vec4 vW,vP; varying vec3 vC,vV; uniform float uLit,uNight; uniform vec3 uWarm,uSkyC,uHorC; float oGl; vec3 oE; vec2 oT;
${HASH}
float ln(float d,float t,float px){return clamp((t+px*.5-d)/px,0.,min(1.,2.*t/px));}`)
      .replace('#include <map_fragment>', `float w=vW.x,h=vW.y,kd=floor(vW.w+.5); vec2 p=vUv; float px=max(length(dFdx(p)),length(dFdy(p)))+1e-6, e=min(p.x,w-p.x), r=vP.w; bool ptd=r>50.; if(ptd)r-=100.; e=min(e,p.y);
if(ptd&&p.y>h-r){float R=(w*w*.25+r*r)/w;e=min(e,R-max(length(p-vec2(R,h-r)),length(p-vec2(w-R,h-r))));}
else if(r>.01&&p.y>h-r){float R=(w*w*.25+r*r)/(2.*r);e=min(e,R-length(p-vec2(w*.5,h-R)));}else e=min(e,h-p.y);
vec2 g=vec2(w,h)/max(vP.xy,vec2(1.)), cell=floor(p/g), lc=p-cell*g, md=min(lc,g-lc); float fw=min(.075,w*.09);
float fr=ln(e,fw,px), mt=kd==2.?.012:kd==1.?.03:.016; fr=max(fr,max(ln(md.x,mt,px),ln(md.y,mt,px))); float sash=vP.z; if(sash>0.){fr=max(fr,ln(abs(p.y-h*sash),.032,px));}
float rn=vW.z; vec3 dc=vec3(.012,.014,.016), em=vec3(0.); oT=vec2(0.); oGl=1.; float rg=.05;
vec3 d=normalize(vec3(vV.xy,max(vV.z,.02)));
if(kd<1.5||kd==7.){ vec3 hb=kd==1.?vec3(4.5,2.1,7.):vec3(1.9,1.55,4.4), c0=vec3((fract(rn*7.3)-.5)*1.2,.55,hb.z*.5), ro=vec3(p.x-w*.5,(kd==1.?p.y-1.9:mod(p.y,3.6)-1.5),0.)-c0; hb.z*=.5;
 vec3 t=(sign(d+1e-5)*hb-ro)/(d+1e-5); float tm=min(t.x,min(t.y,t.z)); vec3 hp=ro+d*tm; vec3 wc=mix(vec3(.62,.55,.46),vec3(.5,.55,.55),fract(rn*13.1)); float dep=(hp.z+hb.z)/(2.*hb.z);
 vec3 rm=wc*(tm==t.y?(d.y>0.?1.25:.35):.8+.2*fract(rn*3.)); if(tm==t.z){vec2 bq=hp.xy*vec2(1.1,1.3)+rn*17.;rm*=.55+.6*step(.5,oh(floor(bq)));} rm*=mix(1.,.55,dep)*(.75+.35*smoothstep(-hb.y,hb.y,hp.y));
 float on1=kd==1.?1.:kd==7.?0.:step(1.-uLit,fract(rn*5.77)); float dl=(1.-uNight); dc=vec3(.004); em=rm*(dl*.10*dot(uSkyC,vec3(.4))*2.*(1.-dep*.7)+ (kd==1.?dl*.10:0.)*vec3(1.,.85,.65)); em+=rm*uWarm*uNight*on1*(kd==1.?1.5:.55+.75*fract(rn*11.));
 if(kd<.5||kd==7.){ float bl=fract(rn*23.7)<.55?fract(rn*41.3)*.62:0.; float bm=smoothstep(-px,px,p.y-h*(1.-bl))*step(.01,bl); vec3 bc=mix(vec3(.55,.52,.45),vec3(.4,.38,.33),fract(rn*91.)); dc=mix(dc,bc*.5,bm); em=mix(em,bc*uWarm*uNight*on1*.55,bm);
  float cu=fract(rn*61.)<.25?1.:0.; float cm=cu*smoothstep(w*.27,w*.24,min(p.x,w-p.x)); dc=mix(dc,vec3(.34,.32,.29)*(.75+.25*sin(p.x*45.)),cm*(1.-bm)); em*=1.-cm*.5; }
 oT=(vec2(oh(cell+rn*31.),oh(cell+rn*57.+4.))-.5)*.035+(vec2(on(p*2.3+rn*9.),on(p*2.1+rn*5.+3.))-.5)*.03; }
else if(kd==2.){ vec2 dq=p*vec2(5.,3.2); dq=vec2(dq.x+dq.y,dq.x-dq.y); vec2 di=floor(dq),df=abs(fract(dq)-.5); float ld=1.-smoothstep(.44,.47,max(df.x,df.y)); float rh=oh(di+rn*7.); vec3 gc=rh<.3?vec3(.45,.08,.06):rh<.55?vec3(.06,.14,.42):rh<.72?vec3(.5,.36,.08):rh<.86?vec3(.08,.28,.12):vec3(.45,.42,.36); gc=mix(vec3(.5,.45,.36),gc,.75); dc=mix(vec3(.02),gc*.09,ld); em=gc*ld*uNight*.55*uWarm; rg=.22; oT=(vec2(rh,fract(rh*7.))-.5)*.12; }
else if(kd==3.){ dc=vec3(.42,.47,.46); em=vec3(.9,.85,.7)*uNight*.35*uLit; rg=.3; oGl=.6; }
else if(kd==4.){ vec2 b=smoothstep(vec2(.05),vec2(.09),md); float pn=b.x*b.y; dc=vC*(.75+.25*pn)*(.9+.2*on(vec2(p.x*24.,p.y*1.6+rn*9.))); fr=0.; rg=.5; oGl=0.; float ga=min(p.x,w-p.x); dc*=.6+.4*smoothstep(0.,.05,e); if(sash>0.)dc*=1.-.6*ln(abs(p.x-w*.5),.008,px); oT=vec2((lc.x<.09&&lc.x>.05)?-.35:(g.x-lc.x<.09&&g.x-lc.x>.05)?.35:0.,(lc.y<.09&&lc.y>.05)?-.35:(g.y-lc.y<.09&&g.y-lc.y>.05)?.35:0.); }
else if(kd==5.){ float up=p.y/h; em=mix(uHorC,uSkyC,up)*(1.-uNight)*(1.5+.5*up)*(.85+.15*oh(cell+rn))+vec3(.10,.085,.07)*uNight*(1.1-up); dc=vec3(.02); rg=.2; oGl=.3; }
else if(kd==6.){ float lv=fract(p.y/.14); dc=vC*(.25+.75*lv); fr*=1.; rg=.7; oGl=0.; oT=vec2(0.,.5); }
if(vP.w<0.){float sh=clamp((.24-(h-p.y))/px+.5,0.,1.)+.6*clamp((.09-p.x)/px+.5,0.,1.);fr*=1.-.0*sh;dc*=1.-.7*min(1.,sh);oGl*=1.-.8*min(1.,sh);}
if(kd==8.){vec2 c8=lc/g-.5;dc=vC*(.62+.6*oh(cell+rn*7.))*(1.12-1.7*dot(c8,c8));em=dc*(vP.z>0.?vP.z:.0);fr=0.;rg=.6;oGl=0.;}
diffuseColor.rgb=mix(dc,vC*(vP.w<0.&&h-p.y<.24?.45:1.),fr); oGl*=1.-fr; oE=em*(1.-fr); if(kd==5.)oE+=vC*fr*.06; float oRg=mix(rg,.55,fr);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=oRg;')
      .replace('#include <normal_fragment_maps>', `{vec3 q0=dFdx(-vViewPosition),q1=dFdy(-vViewPosition);vec2 a0=dFdx(vUv),a1=dFdy(vUv);vec3 Tn=normalize(q0*a1.y-q1*a0.y+1e-7),Bn=normalize(-q0*a1.x+q1*a0.x+1e-7);float sg=sign(a0.x*a1.y-a1.x*a0.y);normal=normalize(normal+(Tn*oT.x+Bn*oT.y)*sg*(1.-fr));}`)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=oE;')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularColor=mix(vec3(.04),vec3(.11),oGl); material.specularColorBlended=material.specularColor;');
  };
  m.customProgramCacheKey = () => key; ctx.materials.register(m, { wet: false }); cache.set(key, m); return m;
}
/** plain emissive lamp glass: white by day, glowing at night */
export function lampMat(ctx, color = 0xffd9a0, int = 6, day = 0) {
  const key = 'lamp' + color + int + day; if (cache.has(key)) return cache.get(key);
  const m = new THREE.MeshStandardMaterial({ color: 0xf4ead8, roughness: 0.4 }), U = { uNight: ctx.env.uniforms.uNight, uLc: { value: new THREE.Color(color).multiplyScalar(int) } };
  m.onBeforeCompile = (s) => { Object.assign(s.uniforms, U); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uNight; uniform vec3 uLc;').replace('#include <emissivemap_fragment>', `totalEmissiveRadiance+=uLc*max(uNight,${day.toFixed(3)});`); };
  m.customProgramCacheKey = () => 'lamp' + day; ctx.materials.register(m, { wet: false, snow: false }); cache.set(key, m); return m;
}

/* ------------------------------------------------------------------ lettering atlas */
export class Signs {
  constructor(ctx, w = 1024, h = 512) { this.ctx = ctx; this.c = document.createElement('canvas'); this.c.width = w; this.c.height = h; this.g = this.c.getContext('2d'); this.x = this.y = 2; this.row = 0; this.n = 0; }
  /** draw(g,w,h) into a w x h px cell -> uvs for MeshBuilder.quad */
  cell(w, h, draw) { const C = this.c; w = Math.ceil(w); h = Math.ceil(h); if (this.x + w + 2 > C.width) { this.x = 2; this.y += this.row + 3; this.row = 0; } if (this.y + h > C.height) console.warn('sign atlas full'); const g = this.g; g.save(); g.beginPath(); g.rect(this.x, this.y, w, h); g.clip(); g.translate(this.x, this.y); draw(g, w, h); g.restore();
    const a = (this.x + 0.5) / C.width, b = (this.x + w - 0.5) / C.width, c = 1 - (this.y + h - 0.5) / C.height, d = 1 - (this.y + 0.5) / C.height; this.x += w + 3; this.row = Math.max(this.row, h); return { uv: [[a, c], [b, c], [b, d], [a, d]], ar: w / h }; }
  text(str, { px = 64, font = 'bold {}px Georgia, "Times New Roman", serif', color = '#fff', bg = null, pad = 0.18, track = 0, vpad = 0.12 } = {}) {
    const f = font.replace('{}', px), g = this.g; g.font = f; if ('letterSpacing' in g) g.letterSpacing = track * px + 'px'; const w = g.measureText(str).width + pad * 2 * px; if ('letterSpacing' in g) g.letterSpacing = '0px';
    return this.cell(w, px * (1 + vpad * 2), (q, W, H) => { if (bg) { q.fillStyle = bg; q.fillRect(0, 0, W, H); } q.font = f; if ('letterSpacing' in q) q.letterSpacing = track * px + 'px'; q.fillStyle = color; q.textAlign = 'center'; q.textBaseline = 'middle'; q.fillText(str, W / 2 + track * px / 2, H / 2 + px * 0.04); });
  }
  /** glow: night emissive strength; alpha: cut-out letters */
  mat({ glow = 0, day = 0, alpha = true, rough = 0.6, metal = 0, side = THREE.FrontSide } = {}) {
    const t = this.tex ||= Object.assign(new THREE.CanvasTexture(this.c), { colorSpace: THREE.SRGBColorSpace, anisotropy: 8 }), m = new THREE.MeshStandardMaterial({ map: t, roughness: rough, metalness: metal, side, transparent: alpha, alphaTest: alpha ? 0.06 : 0, depthWrite: !alpha, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    if (glow) { const U = { uNight: this.ctx.env.uniforms.uNight }; m.onBeforeCompile = (s) => { Object.assign(s.uniforms, U); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uNight;').replace('#include <emissivemap_fragment>', `totalEmissiveRadiance+=diffuseColor.rgb*mix(${day.toFixed(2)},${glow.toFixed(2)},uNight);`); }; m.customProgramCacheKey = () => `sg${glow}|${day}`; }
    return this.ctx.materials.register(m, { wet: false, snow: false });
  }
}

/* ------------------------------------------------------------------ geometry */
const sub = (a, b) => [a[0] - b[0], a[1] - b[1]], len = (a) => Math.hypot(a[0], a[1]);
export const PROFILE = {        // [out, up] bottom -> top, unit = metres at scale 1 (height 1)
  cornice: [[0, 0], [0.06, 0], [0.06, 0.12], [0.16, 0.2], [0.2, 0.3], [0.2, 0.42], [0.62, 0.44], [0.62, 0.62], [0.7, 0.72], [0.82, 0.86], [0.86, 0.9], [0.86, 1], [0, 1.03]],
  band: [[0, 0], [0.5, 0.06], [0.62, 0.25], [0.62, 0.72], [0.9, 0.86], [0.9, 1], [0, 1.08]],
  architrave: [[0, 0], [0.12, 0], [0.12, 0.36], [0.2, 0.38], [0.2, 0.78], [0.34, 0.88], [0.34, 1], [0, 1.02]],
  plinth: [[0.3, 0], [0.3, 0.72], [0.18, 0.86], [0.1, 1], [0, 1]],
  flat: [[0, 0], [1, 0], [1, 1], [0, 1]],
};
export class Kit extends MeshBuilder {
  constructor(ctx, seed = 1) { super(); this.ctx = ctx; this.R = rng(seed); this.W = { p: [], n: [], u: [], w: [], a: [], c: [], i: [] }; this.t0 = performance.now(); this.uo = 0; }
  /** yield to the browser when a slice of work has taken > 6 ms */
  async breathe() { if (performance.now() - this.t0 > 6) { await new Promise(r => setTimeout(r)); this.t0 = performance.now(); } }
  /** facade frame: L,R = [u,v] corners as seen from OUTSIDE (left, right). fn(kit, length) draws with x right, y up, z out */
  face(L, R, fn, y = 0) { const d = sub(R, L), l = len(d), th = Math.atan2(-d[1], d[0]); this.at(L[0], y, L[1], th, 1, () => fn(this, l)); return this; }
  /** quad in the current frame at depth z, uv = (x,y) so courses line up across pieces */
  rect(k, x0, y0, x1, y1, z = 0) { const uo = this.uo; return this.quad(k, [x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z], [[x0 + uo, y0], [x1 + uo, y0], [x1 + uo, y1], [x0 + uo, y1]]); }
  /** wall x0..x1, y0..y1 at depth z with openings [{c,y,w,h,arch}] (arch = rise in m) */
  panel(k, x0, y0, x1, y1, holes = [], z = 0) {
    const H = holes.map(o => ({ a: o.c - o.w / 2, b: o.c + o.w / 2, y0: o.y, y1: o.y + o.h })), ys = [...new Set([y0, y1, ...H.flatMap(o => [o.y0, o.y1])].map(v => +Math.min(y1, Math.max(y0, v)).toFixed(4)))].sort((a, b) => a - b); let open = [];
    for (let i = 0; i < ys.length - 1; i++) { const a = ys[i], b = ys[i + 1], m = (a + b) / 2, cut = H.filter(o => o.y0 < m && o.y1 > m).sort((p, q) => p.a - q.a), run = []; let x = x0; for (const c of cut) { if (c.a > x + 1e-4) run.push([x, Math.min(c.a, x1)]); x = Math.max(x, c.b); } if (x < x1 - 1e-4) run.push([x, x1]);
      const next = []; for (const r of run) { const same = open.find(o => Math.abs(o[0] - r[0]) < 1e-4 && Math.abs(o[1] - r[1]) < 1e-4); if (same) { same.keep = true; next.push(same); } else { const n = [r[0], r[1], a]; next.push(n); n.keep = true; } } for (const o of open) if (!o.keep) this.rect(k, o[0], o[2], o[1], a, z); for (const o of next) o.keep = false; open = next; }
    for (const o of open) this.rect(k, o[0], o[2], o[1], y1, z);
    for (const o of holes) if (o.arch) this._spandrel(k, o, z); return this;
  }
  _arc(o, n) { if (o.pointed) { n = 2 * Math.ceil(n / 2); const r = o.arch, R = (o.w * o.w / 4 + r * r) / o.w, ys = o.y + o.h - r, am = Math.asin(Math.min(1, r / R)), out = []; for (let i = 0; i <= n; i++) { const L = i <= n / 2, t = am * (L ? i : n - i) / (n / 2), dx = -o.w / 2 + R - R * Math.cos(t); out.push([o.c + (L ? dx : -dx), ys + R * Math.sin(t)]); } return out; } const r = o.arch, R = (o.w * o.w / 4 + r * r) / (2 * r), cy = o.y + o.h - R, a0 = Math.asin(Math.min(1, o.w / 2 / R)), out = []; const full = r > o.w / 2 - 1e-3; for (let i = 0; i <= n; i++) { const a = -a0 + 2 * a0 * i / n; out.push([o.c + Math.sin(full ? -Math.PI / 2 + Math.PI * i / n : a) * R, cy + Math.cos(full ? -Math.PI / 2 + Math.PI * i / n : a) * R]); } return out; }
  _spandrel(k, o, z) { const P = this._arc(o, o.seg || (o.w > 2 ? 14 : 8)), top = o.y + o.h, u = this.uo; for (let i = 0; i < P.length - 1; i++) { const a = P[i], b = P[i + 1]; this.quad(k, [a[0], a[1], z], [b[0], b[1], z], [b[0], top, z], [a[0], top, z], [[a[0] + u, a[1]], [b[0] + u, b[1]], [b[0] + u, top], [a[0] + u, top]]); } }
  /** jambs, sill and head from z0 (outer) back to z1 */
  reveal(k, o, z0, z1) {
    const a = o.c - o.w / 2, b = o.c + o.w / 2, y0 = o.y, ys = o.y + o.h - (o.arch || 0);
    this.quad(k, [a, y0, z0], [a, y0, z1], [a, ys, z1], [a, ys, z0]).quad(k, [b, y0, z1], [b, y0, z0], [b, ys, z0], [b, ys, z1]).quad(k, [a, y0, z0], [b, y0, z0], [b, y0, z1], [a, y0, z1]);
    if (!o.arch) this.quad(k, [a, ys, z1], [b, ys, z1], [b, ys, z0], [a, ys, z0]); else { const P = this._arc(o, o.seg || (o.w > 2 ? 14 : 8)); for (let i = 0; i < P.length - 1; i++) { const p = P[i], q = P[i + 1]; this.quad(k, [p[0], p[1], z1], [q[0], q[1], z1], [q[0], q[1], z0], [p[0], p[1], z0]); } } return this;
  }
  /** window quad (one shared draw call). st: {cols,rows,sash(0..1 height of the meeting rail),color,kind} */
  win(x0, y0, w, h, z = 0, st = {}) { return this.winq([x0, y0, z], [x0 + w, y0, z], [x0 + w, y0 + h, z], [x0, y0 + h, z], w, h, st); }
  winq(a, b, c, d, w, h, st = {}) {
    const W = this.W, g = { p: W.p, n: W.n, u: W.u }, U = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], V = [d[0] - a[0], d[1] - a[1], d[2] - a[2]], n = [U[1] * V[2] - U[2] * V[1], U[2] * V[0] - U[0] * V[2], U[0] * V[1] - U[1] * V[0]], uv = [[0, 0], [w, 0], [w, h], [0, h]], C = new THREE.Color(st.color ?? 0xd9d2c2), r = st.rand ?? this.R();
    const q = [a, b, c, d].map((p, i) => { W.w.push(w, h, r, st.kind || 0); W.a.push(st.cols || 1, st.rows || 1, st.sash || 0, (st.arch || 0) + (st.pointed ? 100 : 0)); W.c.push(C.r, C.g, C.b); return this._v(g, p[0], p[1], p[2], n[0], n[1], n[2], uv[i][0], uv[i][1]); }); W.i.push(q[0], q[1], q[2], q[0], q[2], q[3]); return this;
  }
  /** coloured box in the shared window batch (goods, stalls, awnings, furniture); o {cols,rows,glow,top} y = bottom */
  cbox(x, y, z, w, h, d, color, o = {}) { const a = x - w / 2, b = x + w / 2, c = z - d / 2, e = z + d / 2, t = y + h, s = { kind: 8, color, cols: o.cols, rows: o.rows, sash: o.glow || 0 }, f = { ...s, cols: 1, rows: 1 }, T = o.top == null ? s : { ...f, color: o.top };
    this.winq([a, y, e], [b, y, e], [b, t, e], [a, t, e], w, h, s).winq([b, y, c], [a, y, c], [a, t, c], [b, t, c], w, h, s).winq([b, y, e], [b, y, c], [b, t, c], [b, t, e], d, h, f).winq([a, y, c], [a, y, e], [a, t, e], [a, t, c], d, h, f); return this.winq([a, t, e], [b, t, e], [b, t, c], [a, t, c], w, d, { ...T, cols: o.cols, rows: o.rows }); }
  /** opening + reveal + glazing; o {c,y,w,h,arch,depth,...window style} */
  opening(k, o, z = 0) { const d = o.depth ?? 0.3; this.reveal(o.rk || k, o, z, z - d); if (o.glass !== false) this.win(o.c - o.w / 2, o.y, o.w, o.h, z - d, o); return this; }
  /** wall with all its windows */
  wall(k, x0, y0, x1, y1, holes, z = 0) { this.panel(k, x0, y0, x1, y1, holes, z); for (const o of holes) this.opening(k, o, z); return this; }
  /** cheap wall for upper floors: one quad plus flat windows with a painted head shadow. ys = sill heights, n windows per row (or xs array) */
  flatWall(k, x0, y0, x1, y1, n, ys, w, h, st = {}, z = 0) { this.rect(k, x0, y0, x1, y1, z); const X = Array.isArray(n) ? n : Array.from({ length: n }, (_, i) => x0 + (i + 0.5) * (x1 - x0) / n); for (const y of ys) for (const x of X) this.win(x - w / 2, y, w, h, z + 0.02, { cols: 2, rows: 2, sash: 0.5, arch: -1, ...st }); return this; }
  /** box in facade frame: centre x, bottom y, back at z0 front at z1 */
  slab(k, c, y, w, h, z0, z1) { return this.box(k, c, y, (z0 + z1) / 2, w, h, z1 - z0); }
  /** raised architrave of width t around an opening, projecting p */
  surround(k, o, t = 0.18, p = 0.06, z = 0, bottom = false) {
    const a = o.c - o.w / 2, b = o.c + o.w / 2, ys = o.y + o.h - (o.arch || 0), h = ys - o.y; this.slab(k, a - t / 2, o.y, t, h, z, z + p); this.slab(k, b + t / 2, o.y, t, h, z, z + p); if (bottom) this.slab(k, o.c, o.y - t, o.w + 2 * t, t, z, z + p);
    if (!o.arch) this.slab(k, o.c, ys, o.w + 2 * t, t, z, z + p); else this.archRing(k, o, t, z, z + p); return this;
  }
  archRing(k, o, t, z0, z1) { const n = 2 * Math.ceil((o.seg || (o.w > 2 ? 14 : 8)) / 2), P = this._arc(o, n), r = o.arch, R = (o.w * o.w / 4 + r * r) / (2 * r), cy = o.y + o.h - R, Q = o.pointed ? P.map((p, i) => { const R2 = (o.w * o.w / 4 + r * r) / o.w, ys = o.y + o.h - r; if (i === n / 2) return [o.c, ys + Math.sqrt((R2 + t) ** 2 - (R2 - o.w / 2) ** 2)]; const cx = o.c + (i < n / 2 ? 1 : -1) * (R2 - o.w / 2), f = (R2 + t) / R2; return [cx + (p[0] - cx) * f, ys + (p[1] - ys) * f]; }) : P.map(p => { const f = (R + t) / R; return [o.c + (p[0] - o.c) * f, cy + (p[1] - cy) * f]; });
    for (let i = 0; i < n; i++) { const a = P[i], b = P[i + 1], c = Q[i + 1], d = Q[i]; this.quad(k, [a[0], a[1], z1], [b[0], b[1], z1], [c[0], c[1], z1], [d[0], d[1], z1]); this.quad(k, [d[0], d[1], z1], [c[0], c[1], z1], [c[0], c[1], z0], [d[0], d[1], z0]); this.quad(k, [a[0], a[1], z0], [b[0], b[1], z0], [b[0], b[1], z1], [a[0], a[1], z1]); }
    for (const [a, d, s] of [[P[0], Q[0], 1], [P[n], Q[n], -1]]) s > 0 ? this.quad(k, [d[0], d[1], z0], [a[0], a[1], z0], [a[0], a[1], z1], [d[0], d[1], z1]) : this.quad(k, [a[0], a[1], z0], [d[0], d[1], z0], [d[0], d[1], z1], [a[0], a[1], z1]); return this; }
  sill(k, o, z = 0, p = 0.1, h = 0.12, ext = 0.08) { return this.slab(k, o.c, o.y - h, o.w + ext * 2, h, z - 0.02, z + p); }
  keystone(k, o, z = 0, w = 0.3, h = 0.5, p = 0.12) { const y = o.y + o.h - 0.02, a = w * 0.38, b = w * 0.6; return this.prismY(k, [[o.c - a, y], [o.c + a, y], [o.c + b, y + h], [o.c - b, y + h]], z, z + p); }
  /** polygon in the facade plane extruded in z (convex or not), points any winding */
  prismY(k, P, z0, z1, side = k) { let s = 0; P.forEach((a, i) => { const b = P[(i + 1) % P.length]; s += a[0] * b[1] - b[0] * a[1]; }); if (s < 0) P = P.slice().reverse(); const v = P.map(p => new THREE.Vector2(p[0], p[1])), g = this._g(k), o = P.map(p => this._v(g, p[0], p[1], z1, 0, 0, 1, p[0] + this.uo, p[1])); for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(v, [])) g.i.push(o[a], o[b], o[c]);
    if (z1 - z0 > 1e-4) P.forEach((a, i) => { const b = P[(i + 1) % P.length]; this.quad(side, [a[0], a[1], z1], [a[0], a[1], z0], [b[0], b[1], z0], [b[0], b[1], z1], null); }); return this; }
  /** moulding of profile [[out,up]..] swept along a plan path (outside = right-hand normal of a ccw footprint, i.e. path east -> faces north) */
  mould(k, path, y, prof, { closed = false, sx = 1, sy = 1, caps = true } = {}) {
    const N = path.length, segs = closed ? N : N - 1, nor = []; for (let i = 0; i < segs; i++) { const d = sub(path[(i + 1) % N], path[i]), l = len(d) || 1; nor.push([d[1] / l, -d[0] / l]); }
    const mit = path.map((_, i) => { const a = closed ? nor[(i + N - 1) % N] : nor[Math.max(0, i - 1)], b = closed ? nor[i] : nor[Math.min(segs - 1, i)], s = 1 + a[0] * b[0] + a[1] * b[1], f = 1 / Math.max(0.35, s); return [(a[0] + b[0]) * f, (a[1] + b[1]) * f]; }); let u = 0;
    for (let i = 0; i < segs; i++) { const j = (i + 1) % N, A = path[i], B = path[j], ma = mit[i], mb = mit[j], l = len(sub(B, A)); for (let q = 0; q < prof.length - 1; q++) { const [o0, y0] = prof[q], [o1, y1] = prof[q + 1]; if (Math.abs(o0 - o1) + Math.abs(y0 - y1) < 1e-5) continue; const P = (V, m, o, h) => [V[0] + m[0] * o * sx, y + h * sy, V[1] + m[1] * o * sx], v0 = y + y0 * sy, dv = Math.hypot((o1 - o0) * sx, (y1 - y0) * sy);
      this.quad(k, P(B, mb, o0, y0), P(A, ma, o0, y0), P(A, ma, o1, y1), P(B, mb, o1, y1), [[u + l, v0], [u, v0], [u, v0 + dv], [u + l, v0 + dv]]); } u += l; }
    if (!closed && caps) for (const [i, V, m, f] of [[0, path[0], mit[0], 0], [1, path[N - 1], mit[N - 1], 1]]) { const v = prof.map(p => new THREE.Vector2(p[0], p[1])); for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(v, [])) { const T = [a, b, c].map(q => [V[0] + m[0] * prof[q][0] * sx, y + prof[q][1] * sy, V[1] + m[1] * prof[q][0] * sx]); const n0 = nor[i ? segs - 1 : 0], e = [T[1][0] - T[0][0], T[1][1] - T[0][1], T[1][2] - T[0][2]], h = [T[2][0] - T[0][0], T[2][1] - T[0][1], T[2][2] - T[0][2]], nx = e[1] * h[2] - e[2] * h[1], nz = e[0] * h[1] - e[1] * h[0], want = f ? [-n0[1], n0[0]] : [n0[1], -n0[0]]; (nx * want[0] + nz * want[1] > 0) ? this.tri(k, T[0], T[1], T[2]) : this.tri(k, T[0], T[2], T[1]); } } return this;
  }
  /** repeated blocks (dentils, modillions, merlons) along a plan path; out = where their back sits */
  dentils(k, path, y, out, w, h, d, step, { closed = false, bottom = true } = {}) { const N = path.length; for (let i = 0; i < (closed ? N : N - 1); i++) { const A = path[i], B = path[(i + 1) % N], D = sub(B, A), l = len(D), n = Math.max(1, Math.round(l / step)), s = l / n; this.face(B, A, () => { for (let j = 0; j < n; j++) { const x = (j + 0.5) * s, a = x - w / 2, b = x + w / 2, z = out + d; this.quad(k, [a, y, z], [b, y, z], [b, y + h, z], [a, y + h, z]).quad(k, [b, y, z], [b, y, out], [b, y + h, out], [b, y + h, z]).quad(k, [a, y, out], [a, y, z], [a, y + h, z], [a, y + h, out]); if (bottom) this.quad(k, [a, y, out], [b, y, out], [b, y, z], [a, y, z]); else this.quad(k, [a, y + h, z], [b, y + h, z], [b, y + h, out], [a, y + h, out]); } }); } return this; }
  /** surface of revolution, profile [[r,y]..] bottom->top, crisp between segments unless smooth; a0..a1 for part turns */
  turn(k, x, z, prof, seg = 20, { smooth = false, a0 = 0, a1 = Math.PI * 2 } = {}) {
    const g = this._g(k), sn = prof.slice(0, -1).map((p, i) => { const q = prof[i + 1], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; return [(q[1] - p[1]) / l, -(q[0] - p[0]) / l]; });
    for (let i = 0; i < prof.length - 1; i++) { const [r0, y0] = prof[i], [r1, y1] = prof[i + 1]; if (r0 < 1e-4 && r1 < 1e-4) continue; const nA = smooth && i ? [(sn[i][0] + sn[i - 1][0]) / 2, (sn[i][1] + sn[i - 1][1]) / 2] : sn[i], nB = smooth && i < sn.length - 1 ? [(sn[i][0] + sn[i + 1][0]) / 2, (sn[i][1] + sn[i + 1][1]) / 2] : sn[i], base = g.p.length / 3, ra = Math.max(r0, r1), dv = Math.hypot(r1 - r0, y1 - y0);
      for (let s = 0; s <= seg; s++) { const a = a0 + (a1 - a0) * s / seg, c = Math.cos(a), d = Math.sin(a); this._v(g, x + c * r0, y0, z + d * r0, c * nA[0], nA[1], d * nA[0], a * ra, y0); this._v(g, x + c * r1, y1, z + d * r1, c * nB[0], nB[1], d * nB[0], a * ra, y0 + dv); }
      for (let s = 0; s < seg; s++) { const b = base + s * 2; g.i.push(b, b + 1, b + 3, b, b + 3, b + 2); } } return this;
  }
  /** Tuscan / Roman Doric column with entasis, attic base and capital; h = total height, r = lower radius */
  column(k, x, y, z, h, r, seg = 24, { square = true } = {}) {
    const t = r * 0.84, cap = r * 1.05, b = r; if (square) { this.box(k, x, y, z, r * 2.75, r * 0.5, r * 2.75); this.box(k, x, y + h - r * 0.42, z, r * 2.7, r * 0.42, r * 2.7); } const y0 = y + (square ? r * 0.5 : 0), y1 = y + h - (square ? r * 0.42 : 0);
    this.turn(k, x, z, [[b * 1.32, y0], [b * 1.36, y0 + b * 0.1], [b * 1.36, y0 + b * 0.24], [b * 1.28, y0 + b * 0.36], [b * 1.12, y0 + b * 0.42], [b * 1.12, y0 + b * 0.5]], seg, { smooth: true });
    const s0 = y0 + b * 0.5, s1 = y1 - cap, H = s1 - s0, sh = [[b * 1.08, s0], [b * 1.0, s0 + b * 0.18]]; for (let i = 1; i <= 5; i++) { const f = i / 5; sh.push([b + (t - b) * Math.pow(Math.max(0, (f - 0.25) / 0.75), 1.6), s0 + b * 0.18 + (H - b * 0.18) * f]); } this.turn(k, x, z, sh, seg, { smooth: true });
    this.turn(k, x, z, [[t, s1], [t * 1.1, s1 + 0.03], [t * 1.1, s1 + cap * 0.1], [t, s1 + cap * 0.12], [t, s1 + cap * 0.48], [t * 1.12, s1 + cap * 0.5], [t * 1.12, s1 + cap * 0.58], [t * 1.42, s1 + cap * 0.88], [t * 1.46, s1 + cap]], seg); return this;
  }
  /** hipped roof on rect with the ridge along the long side; inset r = run of the slope (defaults to half the short side) */
  hip(k, x0, z0, x1, z1, y0, y1, run = null, cap = k) { const w = x1 - x0, d = z1 - z0, r = run ?? Math.min(w, d) / 2, a = [x0 + r, z0 + r], b = [x1 - r, z1 - r]; const X0 = a[0], Z0 = a[1], X1 = Math.max(a[0], b[0]), Z1 = Math.max(a[1], b[1]);
    const q = (P, Q, R2, S2) => { const e = [Q[0] - P[0], Q[2] - P[2]], l = Math.hypot(...e) || 1, sl = Math.hypot(r, y1 - y0), off = (T) => ((T[0] - P[0]) * e[0] + (T[2] - P[2]) * e[1]) / l; this.quad(k, P, Q, R2, S2, [[0, 0], [l, 0], [off(R2), sl], [off(S2), sl]]); };
    q([x1, y0, z0], [x0, y0, z0], [X0, y1, Z0], [X1, y1, Z0]); q([x0, y0, z1], [x1, y0, z1], [X1, y1, Z1], [X0, y1, Z1]); q([x0, y0, z0], [x0, y0, z1], [X0, y1, Z1], [X0, y1, Z0]); q([x1, y0, z1], [x1, y0, z0], [X1, y1, Z0], [X1, y1, Z1]);
    if (X1 - X0 > 0.02 && Z1 - Z0 > 0.02) this.quad(cap, [X0, y1, Z1], [X1, y1, Z1], [X1, y1, Z0], [X0, y1, Z0]); return this; }
  /** gable roof, ridge along x (or z when alongZ); closes the gables with kWall unless null */
  gable(k, kWall, x0, z0, x1, z1, y0, y1, { alongZ = false, over = 0.3, t = 0.12 } = {}) {
    if (alongZ) { const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, L = z1 - z0, W = x1 - x0; return this.at(cx, 0, cz, Math.PI / 2, 1, () => this.gable(k, kWall, -L / 2, -W / 2, L / 2, W / 2, y0, y1, { over, t })); }
    const m = (z0 + z1) / 2, hw = (z1 - z0) / 2, s = (y1 - y0) / hw, sl = Math.hypot(1, s) * (hw + over), yo = y0 - over * s, a = x0 - over, b = x1 + over;
    this.quad(k, [a, yo, z1 + over], [b, yo, z1 + over], [b, y1, m], [a, y1, m], [[0, 0], [b - a, 0], [b - a, sl], [0, sl]]).quad(k, [b, yo, z0 - over], [a, yo, z0 - over], [a, y1, m], [b, y1, m], [[0, 0], [b - a, 0], [b - a, sl], [0, sl]]);
    if (over > 0) { for (const [x, d] of [[a, -1], [b, 1]]) for (const zz of [z0 - over, z1 + over]) { const P = [x, yo, zz], Q = [x, y1, m], A = [x, yo - t, zz], B = [x, y1 - t, m]; ((zz < m) === (d < 0)) ? this.quad(k, A, B, Q, P) : this.quad(k, B, A, P, Q); }
      this.quad(k, [a, yo - t, z1 + over], [b, yo - t, z1 + over], [b, yo, z1 + over], [a, yo, z1 + over]).quad(k, [b, yo - t, z0 - over], [a, yo - t, z0 - over], [a, yo, z0 - over], [b, yo, z0 - over]); this.quad(k, [a, yo - t, z0 - over], [b, yo - t, z0 - over], [b, y1 - t, m], [a, y1 - t, m]).quad(k, [b, yo - t, z1 + over], [a, yo - t, z1 + over], [a, y1 - t, m], [b, y1 - t, m]); }
    if (kWall) { this.tri(kWall, [x1, y0, z1], [x1, y0, z0], [x1, y1, m]); this.tri(kWall, [x0, y0, z0], [x0, y0, z1], [x0, y1, m]); } return this; }
  /** lettering: s = Signs cell, centre x, bottom y, height h, in the current facade frame */
  sign(k, s, c, y, h, z = 0.02) { const w = h * s.ar; return this.quad(k, [c - w / 2, y, z], [c + w / 2, y, z], [c + w / 2, y + h, z], [c - w / 2, y + h, z], s.uv); }
  /** cast-iron globe lamp on the current frame: post height h */
  lampPost(kIron, kLamp, x, y, z, h = 4.2, globes = 1) { this.turn(kIron, x, z, [[0.22, y], [0.22, y + 0.12], [0.13, y + 0.5], [0.075, y + 0.9], [0.055, y + h - 0.45], [0.09, y + h - 0.4], [0.05, y + h - 0.3]], 8); const at = globes === 1 ? [[0, h]] : Array.from({ length: globes }, (_, i) => [0.42, h - 0.25, i / globes * Math.PI * 2]);
    for (const [r, yy, a] of at) { const gx = x + Math.cos(a || 0) * r, gz = z + Math.sin(a || 0) * r; if (r) this.beam(kIron, [x, y + h - 0.5, z], [gx, y + yy - 0.22, gz], 0.04); this.turn(kLamp, gx, gz, [[0.09, y + yy - 0.2], [0.17, y + yy - 0.08], [0.2, y + yy + 0.03], [0.16, y + yy + 0.15], [0.05, y + yy + 0.22], [0, y + yy + 0.23]], 10, { smooth: true }); } return this; }
  /** bake. mats: {key: material}; win: material for the window batch; F: frame() (sets the street rotation) */
  finish(mats, win, F) {
    const G = this.build(mats), W = this.W; if (W.i.length) { const g = new THREE.BufferGeometry(), f = (n, a, s) => g.setAttribute(n, new THREE.Float32BufferAttribute(a, s)); f('position', W.p, 3); f('normal', W.n, 3); f('uv', W.u, 2); f('aW', W.w, 4); f('aP', W.a, 4); f('aC', W.c, 3); g.setIndex(W.i); const m = new THREE.Mesh(g, win || winMat(this.ctx)); m.name = 'windows'; m.receiveShadow = true; G.add(m); }
    if (F) G.rotation.y = F.rot; this.b.clear(); return G;
  }
}
/** Register warm lamps with the lighting service when it exists. pts: [[u,y,v,intensity,range,color?]] in frame F above baseY */
export function lamps(ctx, key, F, baseY, pts, { nightOnly = true, color = 0xffc98a } = {}) {
  ctx.services.when('lighting').then(L => { try { for (const [u, y, v, i, r, c, dir, cone] of pts) { const [x, z] = F.w(u, v); L.addLight({ x, y: baseY + y, z, color: c ?? color, intensity: i, range: r, nightOnly, ...(dir ? { dir, cone } : {}) }); } } catch (e) { console.warn('lamps', key, e); } });
}
/** wall solids with door gaps for walkable buildings: segs [[u0,v0,u1,v1,thickness]] */
export function wallSolids(F, segs, y0, y1) { return segs.map(([a, b, c, d, t = 0.6]) => { const l = Math.hypot(c - a, d - b) || 1, nx = -(d - b) / l * t / 2, nz = (c - a) / l * t / 2; return { poly: F.poly([[a + nx, b + nz], [c + nx, d + nz], [c - nx, d - nz], [a - nx, b - nz]]), y0, y1 }; }); }
