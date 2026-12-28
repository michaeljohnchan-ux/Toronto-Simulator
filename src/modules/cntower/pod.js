/* The main pod, y 331 to 366 and what stands on its roof.
   The profile (radius, height of every ring) comes from one fit through eight photos: camera of each photo and all rings solved together, tied to the city lidar (ledge y 355, roof 364.4); the photos agree within about 0.3 m.
   Everything goes by twelfths: posts, brackets and panel joints stand at 15.4 + 30 k degrees, on the legs and the valleys; windows and rods seven to a twelfth (84 round); EdgeWalk posts every 10 degrees.
   Draws: the body and the glass from everywhere, the small parts near by. One material for all that is not glass, its paint (colour, roughness, metal, kind of detail) sits in the vertices. */
import * as LIGHTS from './lights.js';
export const Y = 345;
const TAU = Math.PI * 2, RAD = Math.PI / 180, A0 = 15.4 * RAD, T12 = TAU / 12, SEG = 144;
const cos = Math.cos, sin = Math.sin, at = (r, a, y) => [cos(a) * r, y, sin(a) * r];
// colour (linear), roughness, metalness, kind: 0 plain, 1 radome, 2 panelled ring, 3 light metal cladding, 4 crown wall, 5 recess, 6 concrete, 7 open deck, 8 floodlight, 9 ledge grating, 10 lamp under the pod, 11 sheet metal of the plant
const PAINT = {
  radome: [.455, .458, .455, .95, 0, 1], ring: [.36, .36, .352, .8, 0, 2], fascia: [.36, .36, .355, .42, .1, 3], frame: [.105, .102, .10, .6, .1, 3], cover: [.29, .29, .292, .45, .1, 3], crown: [.19, .175, .16, .65, .1, 4], cap: [.40, .395, .375, .55, 0, 3], roof: [.24, .235, .225, .9, 0, 0],
  groove: [.15, .15, .148, .8, 0, 0], sill: [.17, .168, .164, .75, 0, 3], seam: [.05, .048, .046, .8, 0, 0], black: [.012, .012, .014, .8, 0, 5], recess: [.013, .0115, .010, .9, 0, 5], beam: [.028, .026, .024, .85, 0, 5], joist: [.013, .012, .011, .8, 0, 5], bracket: [.046, .044, .041, .85, 0, 6], core: [.026, .025, .023, .9, 0, 6], deck: [.024, .022, .021, .8, 0, 7], rod: [.17, .17, .175, .5, .3, 7], bar: [.09, .09, .095, .5, .3, 7], grate: [.13, .13, .135, .7, .3, 9],
  steel: [.13, .133, .137, .55, .4, 0], sheet: [.34, .335, .315, .7, 0, 11], grey: [.19, .19, .185, .7, .1, 11], pale: [.36, .36, .345, .65, 0, 0], dark: [.035, .035, .04, .6, .2, 0], dish: [.52, .52, .51, .45, 0, 0], flood: [.3, .3, .3, .5, 0, 8], lamp: [.6, .6, .6, .4, 0, 10],
};
const FALLBACK = 'uniform float uNight,uTime; vec3 cnPod(float y,float a){return vec3(1.,.09,.045);} vec3 cnWash(vec3 p,vec3 n){float s=.5+.5*dot(n.xz,vec2(.55,.835));return vec3(1.,.86,.70)*uNight*(.1+.2*s*s);}';
/* shared by both materials: round the tower a = angle, u = metres along the ring; line() = share of a pixel a thin joint covers, so it fades instead of shimmering */
const COMMON = `
varying vec3 vO,vN0;
float pdH(vec2 p){p=fract(p*vec2(.1031,.1030));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x);}
float pdN(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(pdH(i),pdH(i+vec2(1,0)),f.x),mix(pdH(i+vec2(0,1)),pdH(i+vec2(1,1)),f.x),f.y);}
float pdLine(float c,float n,float r,float w,float fw){float p=6.2831853*r/n,d=abs(fract(c*n/6.2831853+.5)-.5)*p;return mix(clamp((w*.5+fw*.5-d)/fw,0.,1.)*min(1.,w/fw),w/p,smoothstep(.35,.8,fw/p));}
float pdBand(float d,float w,float fw){return clamp((w*.5+fw*.5-abs(d))/fw,0.,1.)*min(1.,w/fw);}`;
const varyings = (v, more = '', set = '') => v.replace('#include <common>', `#include <common>\nvarying vec3 vO,vN0;${more}`).replace('#include <begin_vertex>', `#include <begin_vertex>\nvO=position;vN0=normal;${set}`);
const POLAR = `float r0=length(vO.xz),a0=atan(vO.z,vO.x);vec2 tg=vec2(-vO.z,vO.x)/max(r0,.01);float fu=abs(dot(dFdx(vO.xz),tg))+abs(dot(dFdy(vO.xz),tg))+1e-4,fy=fwidth(vO.y)+1e-4,am=a0-${A0.toFixed(5)};`;

/* The lighting patch takes sun and bounce from the city's height field at the same x, z. That map knows only one height per place, the top of the tower: under the pod it would paint the shadow of the tower on the pod's own underside. Up here everything is open, so its share is set to nothing; the real shadow maps stay. */
const open = (m) => { const f = m.onBeforeCompile; m.onBeforeCompile = (s, r) => { f(s, r); s.fragmentShader = s.fragmentShader.replace(/(TsField tsF=tsFieldAt\([^;]*;)/, '$1 tsF.w=0.;'); }; return m; };

function bodyMaterial({ ctx, THREE, led, M }) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .6, vertexColors: true, name: 'cn pod' });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, led.U); s.vertexShader = varyings(s.vertexShader, 'attribute vec3 aP;varying vec3 vP;', 'vP=aP;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vP;${LIGHTS.GLSL_LED || FALLBACK}${COMMON}`).replace('#include <color_fragment>', `#include <color_fragment>
${POLAR}float kd=floor(vP.z+.5),occ=1.,rgh=vP.x,fr=fwidth(r0)+1e-4,rib=0.;
if(kd==1.){ // radome: 72 gores of fabric on hoops, hardly to be seen by day; dust on top, clean below
 rib=pdLine(am,72.,r0,.05,fu);float hoop=pdBand(vO.y-337.1,.05,fy);
 diffuseColor.rgb*=1.-.07*rib-.05*hoop;diffuseColor.rgb*=.985+.03*pdH(vec2(floor(am/6.2831853*72.),floor((vO.y-337.1)*.01)));
 diffuseColor.rgb*=.94+.09*pdN(vec2(a0*9.,vO.y*.55));diffuseColor.rgb*=1.-.2*smoothstep(-.7,-.1,vN0.y)*(1.-smoothstep(-.05,.35,vN0.y));occ=.12; // matt cloth: no gloss along its rim
 diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.10,.098,.092),smoothstep(340.55,340.75,vO.y));} // what of it lies inside the open deck is the deck's floor
else if(kd==2.){ // twelve sectors of seven panels, no two quite alike, a broad joint between sectors, a groove at each rim
 float big=pdLine(am,12.,r0,.34,fu),sm=pdLine(am,84.,r0,.05,fu),id=floor(am/6.2831853*84.);
 diffuseColor.rgb*=.93+.12*pdH(vec2(id,2.))*(1.-smoothstep(.5,1.6,fu))+.05*pdH(vec2(floor(id/7.),7.));
 diffuseColor.rgb*=1.-.24*big-.1*sm;occ=.4;diffuseColor.rgb*=1.-.2*pdBand(r0-18.02,.12,fr);diffuseColor.rgb*=.93+.12*pdN(vO.xz*.7);}
else if(kd==3.){ // painted metal: a joint every second window, streaks below it
 float j=pdLine(am,42.,r0,.035,fu),w=6.2831853/42.*r0,e=(.5-abs(fract(am*42./6.2831853)-.5))*w,nr=1.-smoothstep(.12,.5,fu),pid=floor(am/6.2831853*42.),row=floor((vO.y-361.7)/2.),cap=step(361.6,vO.y);
 float jy=cap*pdBand(fract((vO.y-361.7)/2.)*2.-1.,.03,fy),n1=pdN(vec2(a0*31.,vO.y*.12+3.)),n2=pdN(vec2(a0*r0*1.6,vO.y*2.3)),thin=.97*step(346.2,vO.y)*step(vO.y,348.31)*step(r0,22.32)*step(.5,1.-step(346.62,vO.y)*step(vO.y,348.21))*smoothstep(.14,.27,length(dFdx(vO))+length(dFdy(vO)));occ=1.-thin; // the lips at the glass break into dots once they are finer than a pixel
 diffuseColor.rgb*=(1.-.4*max(j,jy))*(1.-thin)*(.90+.17*pdH(vec2(pid,cap*row+floor(vO.y*.4)*(1.-cap))));
 float dirt=nr*exp(-e*9.)*(.35+.65*n2)*.24+smoothstep(.42,1.,n1)*mix(.05,.30,cap)+cap*.16*smoothstep(1.6,.0,vO.y-361.6)*(.5+n2);
 diffuseColor.rgb*=mix(vec3(1.),vec3(.42,.39,.35),dirt);rgh=clamp(vP.x+(n2-.5)*.22*nr+dirt*.6,.2,1.);}
else if(kd==4.){ // wall behind the EdgeWalk: ribbed sheet, a door here and there
 float w=pdLine(am,144.,r0,.12,fu),dr=step(.86,pdH(vec2(floor(am/6.2831853*48.),4.)))*step(vO.y,357.3);diffuseColor.rgb*=(1.-.34*w)*mix(1.,.55,dr)*(.86+.24*pdN(vec2(a0*13.,vO.y*.5)));diffuseColor.rgb*=1.-.3*pdBand(vO.y-358.4,.14,fy);diffuseColor.rgb*=1.-.35*smoothstep(357.5,355.,vO.y)*pdN(vec2(a0*r0*.9,vO.y*1.4));}
else if(kd==5.){diffuseColor.rgb*=(.75+.5*pdN(vO.xz*.9+vO.y))*(vO.y<340.?smoothstep(7.,14.5,r0)*.85+.15:1.);occ=.12;}
else if(kd==6.){diffuseColor.rgb*=(.8+.35*pdN(vec2(a0*17.+r0*1.3,vO.y*.8)))*mix(.12,1.,smoothstep(8.6,13.,r0));occ=.12;} // the light comes in round the rim: nothing left of it at the hub
else if(kd==7.){occ=.4;if(vN0.y<-.5)diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.45,.43,.41),smoothstep(19.4,20.4,r0)*smoothstep(.91,.97,normalize(vO-cameraPosition+vec3(${M.AXIS[0].toFixed(3)},0.,${M.AXIS[1].toFixed(3)})).y));} // from the foot one sees only the lit edge of the ceiling, from farther off its dark depth
else if(kd==11.){float n=pdN(vec2(dot(vO.xz,vec2(1.3,1.1)),vO.y*.5)),jy=pdBand(fract(vO.y/2.4)*2.4-1.2,.05,fy);diffuseColor.rgb*=(.72+.42*n)*(1.-.35*jy);diffuseColor.rgb*=1.-.3*smoothstep(4.,0.,vO.y-364.4)*n;rgh=.55+.4*n;}
else if(kd==9.){float g=pdLine(am,144.,r0,.1,fu),k=1.-abs(fract(r0/.3)-.5)*2.;diffuseColor.rgb*=1.-.3*g-.35*smoothstep(.75,.95,k)*(1.-smoothstep(.08,.25,fr));diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.22,.035,.028),step(23.02,r0)*step(355.,vO.y));}
if(kd>4.5&&kd<6.5)diffuseColor.rgb*=vec3(1.15,.95,.72); // the blue of the sky does not get in here
diffuseColor.rgb*=mix(1.,.62,smoothstep(.15,1.,-normalize(vN0).y)); // what looks down from here sees a dark city, not a bright lawn`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=rgh;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor=vP.y;')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularColor*=occ;material.specularF90*=occ;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
if(kd==10.)totalEmissiveRadiance+=vec3(1.,.97,.92)*mix(2.2,14.,uNight);
if(uNight>.003){ // the lamps of the radome sit along its lower seam and shine up inside; the open deck above glows in the same colour. Warm floodlights on the edge of the roof light crown, ledge and rail
 vec3 L=cnPod(vO.y,a0),S=pow(L/max(max(L.r,L.g),max(L.b,.01)),vec3(1.35))*max(max(L.r,L.g),L.b),W=vec3(1.,.72,.42);float q=0.;
 if(kd==1.&&vO.y<340.6){float up=clamp((vO.y-332.6)/9.,0.,1.),lp=.5+.5*cos(am*72.+3.14159),fd=1.-smoothstep(.5,2.2,fu);lp=mix(.5,lp,fd);
  float g=(.36+.95*exp(-up*2.8))*(1.-.22*exp(-up*3.)*(1.-lp))*(.86+.28*pdN(vec2(am*36.,vO.y*.12)))*(1.-.16*rib);totalEmissiveRadiance+=uNight*(1.-smoothstep(340.55,340.75,vO.y))*(S*g*.78+vec3(dot(L,vec3(.3,.5,.2)))*g*g*.06);}
 else if(kd==7.||kd==1.)totalEmissiveRadiance+=uNight*S*(vP.y>.3?.35:(vN0.y>.5?2.3:1.9)*(.8+.35*pdN(vec2(am*30.,vO.y*1.5))));
 else {
  if(vO.y>355.01){float hot=.5+.5*cos(a0*38.);q=mix(1.1,.16,smoothstep(367.7,355.,vO.y))*(.7+.5*hot);totalEmissiveRadiance+=diffuseColor.rgb*W*q*uNight*(vO.y>367.75?.35:1.);}
  else if(vO.y>353.05)totalEmissiveRadiance+=diffuseColor.rgb*W*uNight*(.22+1.35*smoothstep(.35,.75,pdN(vec2(a0*1.3+1.,2.))));
  else totalEmissiveRadiance+=(kd>4.5&&kd<6.5?vec3(dot(diffuseColor.rgb,vec3(.33)))*vec3(1.05,1.,.92):diffuseColor.rgb)*(cnWash(vO,normalize(vN0))*(kd==6.?3.6:(kd==5.?2.6:(kd==2.?1.6:.95)))+uNight*L*(kd==3.?.10*smoothstep(350.,344.,vO.y):(kd==2.?.05:0.)));
  if((kd==5.||kd==6.)&&vO.y<340.)totalEmissiveRadiance+=uNight*vec3(1.,.83,.70)*(kd==6.?.052:.024*clamp(diffuseColor.g*110.,.5,1.8))*(.5+.5*smoothstep(8.,14.,r0))*(.75+.5*pdN(vO.xz*.5)); // stray light of the city and the lit shaft
  if(kd==8.)totalEmissiveRadiance+=uNight*vec3(1.,.8,.52)*9.;
 }
}`);
  };
  m.customProgramCacheKey = () => 'cn-pod-body' + (LIGHTS.GLSL_LED ? 1 : 0); return open(ctx.materials.register(m));
}

/* The windows. Glass in a dark tower mirrors little when looked at squarely and a lot at a slant; behind it a dark room of which only the ceiling with its small lamps shows: the view ray is carried on to the ceiling. */
function glassMaterial({ ctx, THREE, led, M }) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .06, metalness: 1, name: 'cn pod glass' });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, led.U); s.vertexShader = varyings(s.vertexShader);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${LIGHTS.GLSL_LED || FALLBACK}${COMMON}`).replace('#include <color_fragment>', `#include <color_fragment>
${POLAR}vec3 V=normalize(vO-(cameraPosition-vec3(${M.AXIS[0].toFixed(3)},0.,${M.AXIS[1].toFixed(3)}))),N0=normalize(vN0);
float hi=step(350.,vO.y),id=floor(am/6.2831853*84.),mul=pdLine(am,84.,r0,.085,fu),cs=clamp(-dot(V,N0),0.,1.),h1=pdH(vec2(id,hi+3.)),pane=1.-smoothstep(.5,1.8,fu);
mul=max(mul,pdBand(vO.y-mix(346.62,350.38,hi),.1,fy));mul=max(mul,pdBand(vO.y-mix(348.17,353.03,hi),.1,fy));
float rf=mix(.03+min(.24,.5*pow(1.-cs,1.9)),mix(.012+pow(1.-cs,3.)*mix(.2,.8,smoothstep(.8,.99,V.y)),.07+.8*pow(1.-cs,3.),smoothstep(.12,-.1,V.y)),hi);rf*=1.-.85*(1.-hi)*smoothstep(.78,.93,V.y);vec3 tint=mix(vec3(.90,.95,1.),vec3(.96,.96,1.),hi);
diffuseColor.rgb=mix(tint*rf*(1.+(h1-.5)*.16*pane),vec3(.012,.012,.014),mul);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=.05;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor=1.;').replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularF90=mix(rf,.04,mul);')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
{float yc=mix(348.6,353.4,hi),yf=mix(345.6,349.9,hi),t=V.y>0.?(yc-vO.y)/max(V.y,.02):(yf-vO.y)/min(V.y,-.02);vec3 q=vO+V*min(t,14.);float rq=length(q.xz),aq=atan(q.z,q.x),dep=max(0.,r0-rq),up=step(0.,V.y);
vec3 room=vec3(.013,.012,.011)*exp(-dep*.22)*mix(vec3(1.7,1.8,2.),vec3(1.),up)*(.7+.6*pdN(q.xz*.6));
float row=floor((22.6-rq)/1.7),ia=floor(aq/6.2831853*63.),on=step(mix(.9,.35,uNight),pdH(vec2(ia,row+hi*9.)))*step(row,4.)*up;vec2 dl=vec2(fract((22.6-rq)/1.7)-.5,fract(aq/6.2831853*63.)-.5)*vec2(1.7,rq*.0997);
float sz=max(.09,fu*.7),lm=on*smoothstep(sz*1.5,sz*.6,length(dl))*min(1.,.02/(sz*sz));
float lit=step(.62,pdN(vec2(id*.21,hi*7.+2.)))*(1.-hi);
vec3 inside=room*mix(1.,.0,uNight)+lm*vec3(1.,.9,.74)*mix(1.6,2.6,uNight)+uNight*vec3(1.,.72,.42)*(exp(-dep*.22)*mix(.05,.02,hi)+lit*.8*(.35+.65*pdH(vec2(id*3.+floor(vO.y*2.5),5.))));
totalEmissiveRadiance+=inside*(1.-rf)*(1.-mul);}`);
  };
  m.customProgramCacheKey = () => 'cn-pod-glass' + (LIGHTS.GLSL_LED ? 1 : 0); return open(ctx.materials.register(m));
}

/** ring surface: profile [[r, y], ...] with the outside to the right hand when it goes up (falling = facing the axis, outward at one height = facing down). Bends under ~33 degrees are smoothed */
function rev(b, k, prof, seg = SEG, a0 = A0, a1 = A0 + TAU) {
  const g = b._g(k), nf = []; for (let i = 0; i + 1 < prof.length; i++) { const dr = prof[i + 1][0] - prof[i][0], dy = prof[i + 1][1] - prof[i][1], l = Math.hypot(dr, dy) || 1; nf.push([dy / l, -dr / l]); }
  for (let i = 0; i + 1 < prof.length; i++) {
    const n = nf[i], mixN = (o) => o && o[0] * n[0] + o[1] * n[1] > .84 ? [o[0] + n[0], o[1] + n[1]] : n, nA = mixN(nf[i - 1]), nB = mixN(nf[i + 1]), A = prof[i], B = prof[i + 1]; let p = null;
    for (let s = 0; s <= seg; s++) { const t = a0 + (a1 - a0) * s / seg, c = cos(t), q = sin(t), v = [b._v(g, A[0] * c, A[1], A[0] * q, nA[0] * c, nA[1], nA[0] * q, 0, 0), b._v(g, B[0] * c, B[1], B[0] * q, nB[0] * c, nB[1], nB[0] * q, 0, 0)]; if (p) g.i.push(v[0], p[0], p[1], v[0], p[1], v[1]); p = v; }
  }
}
/** one mesh out of all keys of a builder, their paint in the vertices */
function merge(THREE, b, mat, name, cast) {
  let nv = 0, ni = 0; for (const g of b.b.values()) { nv += g.p.length / 3; ni += g.i.length; }
  const P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), C = new Float32Array(nv * 3), S = new Float32Array(nv * 3), I = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni); let o = 0, q = 0;
  for (const [k, g] of b.b) { P.set(g.p, o * 3); N.set(g.n, o * 3); const c = PAINT[k], n = g.p.length / 3; if (c) for (let i = o; i < o + n; i++) { C.set(c.slice(0, 3), i * 3); S.set(c.slice(3), i * 3); } for (const i of g.i) I[q++] = i + o; o += n; }
  const geo = new THREE.BufferGeometry(); for (const [n, a] of [['position', P], ['normal', N], ['color', C], ['aP', S]]) geo.setAttribute(n, new THREE.BufferAttribute(a, 3)); geo.setIndex(new THREE.BufferAttribute(I, 1));
  const m = new THREE.Mesh(geo, mat); m.name = name; m.castShadow = cast; m.receiveShadow = true; return m;
}

// radome: its section is a flattened egg, 21.55 m out at y 336.9
const EGG = (() => { const L = []; for (let i = 0; i <= 20; i++) { const u = (-52 + 107 * i / 20) * RAD; L.push([14.17 + 7.38 * cos(u), 336.88 + (u < 0 ? 5.15 : 5.76) * sin(u)]); } return L; })();
const FRAME = [[20.4, 340.6], [21.2, 344.6]], shaftR = (i) => i % 2 ? 8.75 : i % 4 === 0 ? 7.45 : 9.35;       // how far out the shaft reaches at bracket i

function body(b, M) {
  // recess: ceiling, wall, the ring beam the twelve brackets carry, the shaft going on up into the dark
  rev(b, 'recess', [[7, 338.9], [15.3, 338.9], [15.45, 334.6], [15.9, 332.5], [15.98, 332.02]]); rev(b, 'beam', [[12.35, 338.2], [12.35, 336.95], [13.75, 336.95], [13.75, 338.2]], 72);
  b.prism('core', M.outline(M.SHAFT_TOP).map(p => [p[0] * .997, p[1] * .997]), M.SHAFT_TOP - .4, 339, { cap: false }); { const L = M.outline(M.SHAFT_TOP - .3); for (let i = 1; i < 11; i++) { const q = [0, i, i + 1].map(j => [L[j][0], M.SHAFT_TOP - .3, L[j][1]]); b.tri('core', q[0], q[1], q[2]); b.tri('core', q[0], q[2], q[1]); } }   // lid, so no sky shows past the lift shafts
  for (let i = 0; i < 12; i++) { const a = A0 + i * T12, r0 = shaftR(i) - .15, c = cos(a), s = sin(a), w = .21, y0 = 331.9, p = (r, y, l) => [c * r - s * l, y, s * r + c * l], L = [[r0, y0], [r0 + .5, y0 + .1], [13, 337.1], [13, 339], [r0, 339]];
    for (const l of [-w, w]) { const q = L.map(([r, y]) => p(r, y, l)); for (let j = 1; j < 4; j++) l > 0 ? b.tri('bracket', q[0], q[j], q[j + 1]) : b.tri('bracket', q[0], q[j + 1], q[j]); }
    for (let j = 0; j < 2; j++) b.quad('bracket', p(...L[j], w), p(...L[j], -w), p(...L[j + 1], -w), p(...L[j + 1], w)); }
  // panelled ring, groove, radome, open deck behind it
  rev(b, 'ring', [[15.98, 332.02], [18.42, 332.66]]); rev(b, 'groove', [[18.42, 332.66], [18.6, 332.84], [EGG[0][0], EGG[0][1]]]); rev(b, 'radome', EGG);
  const top = EGG.at(-1); rev(b, 'deck', [top, [17.6, 341.62], [17.6, 344.85], [21.22, 344.85]]);
  // frame of the deck: a leaning band with twelve openings, their corners rounded
  const [f0, f1] = FRAME, dr = f1[0] - f0[0], dy = f1[1] - f0[1], len = Math.hypot(dr, dy), n = [dy / len, -dr / len], g = b._g('frame'), half = .5 / 21, cor = .26, LIN = .88, X = [];
  for (let j = 0; j <= 4; j++) { const x = cor * (1 - cos(j / 4 * Math.PI / 2)); X.push([half + x / 21, (cor - Math.sqrt(Math.max(0, cor * cor - (cor - x) ** 2))) / len]); }
  const F = [[0, 1], ...X]; for (let j = 1; j < 7; j++) F.push([X[4][0] + (T12 / 2 - X[4][0]) * j / 6, 0]); const all = [...F, ...F.slice(0, -1).reverse().map(([a, e]) => [T12 - a, e])];
  const put = (a, t, d = 0) => { const r = f0[0] + dr * t - n[0] * d, y = f0[1] + dy * t - n[1] * d; return b._v(g, cos(a) * r, y, sin(a) * r, n[0] * cos(a), n[1], n[0] * sin(a), 0, 0); }, P = (a, t, d) => { const r = f0[0] + dr * t - n[0] * d, y = f0[1] + dy * t - n[1] * d; return at(r, a, y); };
  for (let i = 0; i < 12; i++) for (let j = 0; j + 1 < all.length; j++) { const o = A0 + i * T12, [a, e] = all[j], [c, h] = all[j + 1], strip = (ta0, ta1, tc0, tc1) => { const v = [put(o + a, ta0), put(o + c, tc0), put(o + c, tc1), put(o + a, ta1)]; g.i.push(v[0], v[2], v[1], v[0], v[3], v[2]); };
    if (e === 1 || h === 1) { strip(0, 1, 0, 1); const jamb = e === 1 ? c : a, s = e === 1 ? 1 : -1; const q = [P(o + jamb, cor / len, 0), P(o + jamb, cor / len, .35), P(o + jamb, LIN - cor / len, .35), P(o + jamb, LIN - cor / len, 0)]; s > 0 ? b.quad('deck', q[0], q[1], q[2], q[3]) : b.quad('deck', q[1], q[0], q[3], q[2]); continue; }
    strip(0, .03 + e, 0, .03 + h); strip(LIN - e, 1, LIN - h, 1); b.quad('deck', P(o + a, LIN - e, 0), P(o + c, LIN - h, 0), P(o + c, LIN - h, .35), P(o + a, LIN - e, .35)); }
  rev(b, 'frame', [[f1[0] - .09, f1[1] - .3], [21.35, 345], [21.98, 346.05]]); rev(b, 'seam', [[21.98, 346.05], [21.98, 346.22], [22.16, 346.25]]); rev(b, 'sill', [[22.16, 346.25], [22.2, 346.29], [22.2, 346.56], [21.98, 346.6]]);
  rev(b, 'seam', [[21.98, 348.2], [22.27, 348.23]]); rev(b, 'fascia', [[22.27, 348.23], [22.31, 348.27], [22.42, 350.2], [22.34, 350.3], [22.1, 350.32]]);
  rev(b, 'cover', [[22.19, 346.5], [22.2, 348.02], [21.95, 348.06]], 24, A0 - T12, A0 + T12); for (const e of [A0 - T12, A0 + T12]) b.box('fascia', cos(e) * 22.05, 346.25, sin(e) * 22.05, .36, 1.85, .28, -e);
  // the track of the window cleaning rig: a pale strip up the glass in one place
  const ta = A0 + 6 * T12, tq = (r, y, l) => [cos(ta) * r - sin(ta) * l, y, sin(ta) * r + cos(ta) * l]; for (const [r0, y0, r1, y1] of [[22.16, 346.5, 22.2, 348.3], [22.4, 350.2, 23.18, 353.2]]) { b.quad('cover', tq(r0, y0, .62), tq(r0, y0, -.62), tq(r1, y1, -.62), tq(r1, y1, .62)); for (const s of [-1, 1]) { const q = [tq(r0, y0, .62 * s), tq(r0 - .4, y0, .62 * s), tq(r1 - .4, y1, .62 * s), tq(r1, y1, .62 * s)]; s > 0 ? b.quad('cover', q[1], q[0], q[3], q[2]) : b.quad('cover', ...q); } }
  // EdgeWalk ledge, wall behind it, pale rim, roof
  rev(b, 'black', [[23.0, 353.06], [23.1, 353.08]]); rev(b, 'fascia', [[23.1, 353.08], [23.2, 353.1], [23.32, 354.72], [23.32, 355.0]]); rev(b, 'grate', [[23.32, 355.0], [23.24, 355.06], [18.72, 355.06]]);
  rev(b, 'crown', [[18.72, 355.06], [17.0, 361.5]]); rev(b, 'black', [[17.0, 361.5], [17.36, 361.54]]); rev(b, 'cap', [[17.36, 361.54], [17.44, 361.7], [17.35, 362.3], [15.95, 367.2], [15.75, 367.7], [15.4, 367.7], [15.3, 364.45]]); rev(b, 'roof', [[15.3, 364.45], [5.2, 364.6]], 72);
  // plant on the roof: a stepped cluster close against the upper shaft on the west, a lower one on the east, small units round them
  const box = (k, a, r, y, w, h, d, t = 0, l = 0, o) => b.box(k, cos(a) * r - sin(a) * l, y, sin(a) * r + cos(a) * l, d, h, w, -a + t, o), W = 226 * RAD, E = 52 * RAD, R0 = 364.4, IN = 1.5;       // the faces of the shaft stand 4.95 m out
  for (const [k, a, r, w, y1, d, l] of [['sheet', W, 7.9, 3.6, 381.4, 2.6, .5], ['grey', W, 8.6, 2.4, 380.2, 2.4, -2.1], ['sheet', W, 9.9, 3.4, 378.6, 1.9, 1.1], ['grey', W, 10.4, 4.6, 372.2, 2.8, -.6], ['sheet', W, 9.2, 1.8, 374.6, 2.2, 3.4], ['sheet', E, 8, 4.2, 378, 2.6, -.4], ['grey', E, 9.6, 3, 375.2, 2, .8], ['sheet', E, 10.4, 4.4, 369.4, 2.6, -1.2], ['grey', E, 8.6, 2, 371.6, 2.4, 3], ['grey', 100 * RAD, 8.2, 3, 370.8, 2.2, 0], ['sheet', 168 * RAD, 8.4, 3.4, 369.6, 2, .4], ['grey', 285 * RAD, 8.3, 3.2, 370.4, 2.4, 0], ['sheet', 340 * RAD, 8.6, 2.6, 368.8, 2, .5]]) { box(k, a, r - IN, R0, w, y1 - R0, d, 0, l); box('dark', a, r - IN, y1, w + .14, .14, d + .14, 0, l); }
  for (const [a, r, l, y, w, h] of [[W, 9.24, .5, 379.2, 2.2, 1.7], [W, 10.88, 1.1, 374.2, 1.9, 1.4], [W, 11.83, -.6, 368.4, 3.4, 1.8], [E, 9.33, -.6, 374, 2.2, 1.1], [E, 11.73, -1.2, 366.4, 3.2, 1.7], [168 * RAD, 9.43, .4, 366.6, 2, 1.6], [285 * RAD, 9.53, 0, 366.8, 2, 1.8]]) box('dark', a, r - IN, y, w, h, .06, 0, l, { bottom: true });      // louvres
  for (let i = 0; i < 13; i++) { const a = (i * 27.7 + 14) * RAD, q = i * 7 % 5; box(['sheet', 'steel', 'dark', 'grey', 'steel'][q], a, 12 + q * .4, R0, 1.3 + q * .4, .9 + (i * 3 % 4) * .5, 1.2 + (i % 3) * .5, (i % 3 - 1) * .2); }
}
function windows(b) { rev(b, 'glass', [[21.98, 346.58], [22.0, 348.22]]); rev(b, 'glass', [[22.1, 350.3], [23.0, 353.08]]); }

function smallParts(b) {
  const [f0, f1] = FRAME, fp = (t, d, a) => at(f0[0] + (f1[0] - f0[0]) * t - d, a, f0[1] + (f1[1] - f0[1]) * t);
  for (let i = 0; i < 84; i++) if (i % 7) { const a = A0 + i / 84 * TAU; b.beam('rod', fp(.02, .16, a), fp(.99, .16, a), .06, .06); }       // rods of the open deck
  const hoop = (k, r, y, w, seg = SEG) => rev(b, k, [[r - w / 2, y + w / 2], [r - w / 2, y - w / 2], [r + w / 2, y - w / 2], [r + w / 2, y + w / 2], [r - w / 2, y + w / 2]], seg); hoop('bar', 20.4, 341.9, .06);
  // EdgeWalk: rail overhead on posts, their arms to the wall, cable and toe rail along the edge
  hoop('dark', 22.35, 358.8, .2); hoop('steel', 23.2, 355.45, .05); hoop('steel', 22.7, 356.2, .035);
  for (let i = 0; i < 36; i++) { const a = A0 + i * TAU / 36; b.beam('dark', at(22.45, a, 355.06), at(22.32, a, 359.7), .19, .19).beam('steel', at(22.85, a, 359), at(17.75, a, 359.3), .1, .1).beam('steel', at(20.3, a, 359.1), at(22.38, a, 357.6), .06, .06); if (i % 3 === 0) b.beam('steel', at(22.35, a + .06, 358.7), at(21.4, a + .09, 356.1), .025, .025); }
  // the rig: cradle hanging over the edge from a carriage on the ledge
  { const a = 190 * RAD, p = (r, y, l) => [cos(a) * r - sin(a) * l, y, sin(a) * r + cos(a) * l], box = (k, r, y, l, w, h, d) => { const q = p(r, 0, l); b.box(k, q[0], y, q[2], d, h, w, -a, { bottom: true }); };
    box('steel', 20.4, 355.3, 0, 2.2, 1.7, 2.6); box('dark', 20.4, 357, 0, 1.6, 1.1, 1.8); box('dark', 23.6, 352.5, 0, 2.1, 1.3, .9); box('steel', 23.6, 353.8, 0, 2.2, .1, 1);
    for (const l of [-.9, .9]) b.beam('pale', p(20.4, 358.2, l), p(23.7, 356.6, l), .2, .26).beam('pale', p(20.4, 356.2, l), p(22.7, 357.2, l), .12, .12).beam('pale', p(23.6, 356.6, l), p(23.6, 353.8, l), .1, .1); }
  // floodlights hung out along the edge of the roof, where lights.js lets them shine (38, three gaps), a railing above them
  for (let i = 0; i < 38; i++) { const d = i / 38 * 360 + 1.5 + 2.2 * sin(i * 5.3), g = ((d - 238.5) % 120 + 120) % 120; if (g < 7 || g > 113) continue; const a = d * RAD, q = at(16.32, a, 0), f = at(16.45, a, 0); b.beam('steel', at(15.8, a, 367.3), at(16.35, a, 366.9), .07, .07); b.box('dark', q[0], 366.76, q[2], .22, .46, .6, -a, { bottom: true }); b.box('flood', f[0], 366.8, f[2], .04, .38, .52, -a); }
  hoop('steel', 15.5, 368.6, .05, 72); for (let i = 0; i < 48; i++) { const a = i * TAU / 48 + .05; b.beam('steel', at(15.5, a, 367.6), at(15.5, a, 368.62), .045, .045); }
  // ducts, pipes and ladders on the plant and along the foot of the shaft
  { const p = (a, r, l, y) => at(1, a, y).map((v, i) => i === 1 ? y : v * (r - 1.5) + (i ? cos(a) : -sin(a)) * l), W = 226 * RAD, E = 52 * RAD;
    for (const [k, a, r, l, y0, y1, w] of [['steel', W, 9.35, 2.0, 378.6, 383.4, .22], ['dark', W, 9.3, -.9, 372.4, 386, .16], ['grey', W, 11.2, 2.2, 364.4, 376.4, .5], ['steel', W, 9.95, -2.6, 372.3, 381, .18], ['steel', E, 9.5, -2, 369.5, 378, .2], ['dark', E, 9.4, 2.1, 364.4, 377, .24], ['steel', 100 * RAD, 7.6, 2, 364.4, 379, .22], ['steel', 140 * RAD, 7.7, 1.4, 364.4, 376.5, .16], ['dark', 176 * RAD, 7.7, -1.6, 364.4, 377, .2], ['steel', 300 * RAD, 7.6, 1.8, 364.4, 374, .2]]) b.beam(k, p(a, r, l, y0), p(a, r, l, y1), w, w);
    b.beam('grey', p(W, 11.2, 2.2, 376.2), p(W, 9.4, 1.4, 376.2), .5, .5).beam('grey', p(E, 9.6, .8, 373.8), p(E, 7.2, .8, 374.8), .7, .6).beam('steel', p(W, 9.9, 1.1, 378.7), p(W, 9.9, 1.1, 381.4), .1, .1).beam('steel', p(W, 8.2, .9, 381.5), p(W, 8.2, .9, 386), .1, .1);
    for (const [a, r, l, y0, y1] of [[W, 10.95, .2, 364.4, 379.4], [E, 9.4, -1.6, 369.4, 378.8]]) { for (const s of [-.22, .22]) b.beam('steel', p(a, r, l + s, y0), p(a, r, l + s, y1), .05, .05); for (let y = y0 + .4; y < y1; y += .8) b.beam('steel', p(a, r, l - .22, y), p(a, r, l + .22, y), .04, .04); }
    for (const [a, r, l, y, n] of [[W, 7.9, .5, 381.5, 3.4], [W, 10.4, -.6, 372.3, 4.4], [E, 8, -.4, 378.1, 4]]) for (const s of [-1, 1]) b.beam('steel', p(a, r + s * 1.2, l - n / 2, y + 1), p(a, r + s * 1.2, l + n / 2, y + 1), .05, .05).beam('steel', p(a, r + s * 1.2, l - n / 2, y), p(a, r + s * 1.2, l - n / 2, y + 1), .05, .05).beam('steel', p(a, r + s * 1.2, l + n / 2, y), p(a, r + s * 1.2, l + n / 2, y + 1), .05, .05); }
  // dishes, whips and a small lattice mast
  const dish = (a, r, y, R, tilt = 0) => { const c = at(r, a, y), L = []; for (let i = 0; i <= 5; i++) L.push([R * i / 5, -.32 * R * (1 - (i / 5) ** 2)]); const s = 18; b.at(c[0], c[1], c[2], -a + tilt, 1, () => { const g = b._g('dish'); for (const f of [1, -1]) { let o = null; for (const [q, d] of L) { const row = []; for (let j = 0; j <= s; j++) { const t = j / s * TAU, e = d * .9 / R; row.push(b._v(g, d + (f < 0 ? -.03 : 0), q * cos(t), q * sin(t), f, e * cos(t) * f, e * sin(t) * f, 0, 0)); } if (o) for (let j = 0; j < s; j++) f > 0 ? g.i.push(o[j], row[j], row[j + 1], o[j], row[j + 1], o[j + 1]) : g.i.push(o[j], row[j + 1], row[j], o[j], o[j + 1], row[j + 1]); o = row; } } }); b.beam('steel', [c[0], y, c[2]], at(r - .9, a, y - .2), .18, .18).beam('steel', at(r - .9, a, 364.5), at(r - .9, a, y + R * .7), .16, .16); };
  dish(30 * RAD, 13.2, 367.6, 1.2, .3); dish(118 * RAD, 13.4, 367.4, 1, -.2); dish(163 * RAD, 13.1, 368.2, 1.4); dish(250 * RAD, 13.2, 367.5, 1.1, .3); dish(290 * RAD, 13, 368, 1.3, -.3); dish(190 * RAD, 10.6, 374.4, 1.3); dish(345 * RAD, 13.2, 367.3, .9);
  for (const [a, r, h] of [[12, 14.6, 5], [60, 14.2, 7.5], [104, 14.7, 4], [148, 14.4, 6.5], [212, 14.6, 5], [268, 14.3, 8.5], [312, 14.5, 4.5]]) b.beam('steel', at(r, a * RAD, 364.5), at(r, a * RAD, 366.4 + h), .09, .09);
  { const a = 242 * RAD, c = at(10.4, a, 0), w = .42, y1 = 390; for (const [x, z] of [[w, w], [-w, w], [w, -w], [-w, -w]]) b.beam('steel', [c[0] + x, 364.5, c[2] + z], [c[0] + x * .5, y1, c[2] + z * .5], .09, .09); for (let y = 366; y < y1; y += 2) { const e = w * (1 - (y - 364) / 52); b.beam('steel', [c[0] - e, y, c[2] - e], [c[0] + e, y + 2, c[2] - e], .05, .05).beam('steel', [c[0] + e, y, c[2] + e], [c[0] - e, y + 2, c[2] + e], .05, .05).beam('steel', [c[0] - e, y, c[2] + e], [c[0] - e, y + 2, c[2] - e], .05, .05); } }
  // inside the recess: joists under the ceiling, struts to the ring beam, pipes, boxes, the two lamps that burn by day too
  for (let i = 0; i < 36; i++) { const a = A0 + (i + .5) * TAU / 36; b.beam('joist', at(9.6, a, 338.7), at(12.4, a, 338.7), .14, .36); }
  hoop('joist', 10.8, 338.3, .18, 48); hoop('joist', 11.6, 338.4, .12, 48);
  for (let i = 0; i < 16; i++) { const a = (i * 23.7 + 20) * RAD; if (Math.abs(((a - A0) / T12 + 1000) % 1 - .5) > .38) continue; const q = at(10.2 + i * 5 % 3 * .8, a, 0); b.box(i % 3 ? 'joist' : 'bracket', q[0], 337 + i % 4 * .3, q[2], .7 + i % 3 * .4, 1.2, .9 + i % 2 * .7, -a, { bottom: true }); }
  for (const [k, a, r, e] of [['lamp', 54.5, 11.2, .3], ['lamp', 63.5, 11.2, .3], ['flood', 115, 9.6, .6]]) { const q = at(r, a * RAD, 0); const y = k === 'flood' ? 335.45 : 337; b.box(k, q[0], y, q[2], e, .14, e, 0, { bottom: true }).beam('joist', [q[0], y + .1, q[2]], [q[0], 338.8, q[2]], .08); }
}

export function build(kit) {
  const { THREE, MeshBuilder, M, ctx } = kit, mat = bodyMaterial(kit), always = new THREE.Group(), near = new THREE.Group(); let b = new MeshBuilder(); body(b, M); always.add(merge(THREE, b, mat, 'cntower-pod-body', true));
  b = new MeshBuilder(); windows(b); always.add(merge(THREE, b, glassMaterial(kit), 'cntower-pod-glass', false)); b = new MeshBuilder(); smallParts(b); near.add(merge(THREE, b, mat, 'cntower-pod-parts', false));
  return { always, near };
}
