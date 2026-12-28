/* Materials of the tower that more than one part uses. Register every lit material once (ctx.materials.register).
   concrete: raw slip-formed concrete. Works on any geometry in the tower's own metres whose uv.x runs along the wall in metres (MeshBuilder does); height comes from the position. Lift lines every 6.1 m, tone of each day's pour, drag marks, water runs,
   and on the shaft itself (below y 333) the dirt in the corners of the lift housings, the paler frame round the lift glass and the cable down each leg. */
import * as THREE from 'three';
import * as lights from './lights.js';
import { D2R, LEG, mix } from './measure.js';
/** the lift housing that stands in each valley, at height y: f = distance of its front from the axis, g = half width of the glass, w = half width of the front, c, s = reach and half width of the corner where it meets the legs */
export const BOX = { f: [8.6, 7.9], g: 2.38, w: 3.2, c: [6.7, 6.3], s: [4.1, 3.7], RAIL: 1.372, rail0: 83.05 % 1.372, BOLT: 4.116, bolt0: 79.45 % 4.116, GLASS_TOP: 314.4 };
export const boxAt = (y) => { const t = (y - 4.4) / 326; return { f: mix(...BOX.f, t), g: BOX.g, w: BOX.w, c: mix(...BOX.c, t), s: mix(...BOX.s, t) }; };
// the night lighting as the lights part gives it; without it plain red shafts and a little warm city light
/** 1 = sky fully covered: no edges of shadows then, and walls stand darker against the sky. Otherwise a little of the sky's blue is taken out of the shade, as in the photos (shaft.js keeps it up to date) */
export const uDull = { value: 0 }, DULL = 'reflectedLight.directDiffuse*=1.-.8*uDull; reflectedLight.indirectDiffuse*=mix(mix(vec3(1.11,1.07,1.02),vec3(1.),uNight),vec3(1.,.985,.97),uDull);';
export const LED = lights['GLSL_LED'] || 'uniform float uNight,uTime;\nvec3 cnLed(float y,float a){return vec3(1.,.02,.04);}\nvec3 cnWash(vec3 p,vec3 n){return vec3(1.,.86,.7)*uNight*.16;}\n';
/* The city's light model takes what a wall gets from below from the ground right at its foot. In the tower's own shadow that is little, and the outline of that shadow ran up the legs to the pod as a hard line. The tower sees the whole neighbourhood, so here
   the ground always counts as lit; the dark corners at the foot are the shaders' own. For every material of the tower: kit.ctx registers through here. */
function high(mat) {
  const c = mat.onBeforeCompile, k = mat.customProgramCacheKey; mat.onBeforeCompile = (s, r) => { c.call(mat, s, r); s.fragmentShader = s.fragmentShader.replace('float gy=tsF.i.x,Ho=', 'tsF.i.z=tsF.i.x-9.; float gy=tsF.i.x,Ho='); };
  mat.customProgramCacheKey = () => k.call(mat) + '|high'; return mat;
}
const highUp = (ctx) => { const m = ctx.materials, own = Object.create(m, { register: { value: (mat, o) => { if (Array.isArray(mat)) { mat.forEach(x => own.register(x, o)); return mat; } if (!mat || m.all.has(mat)) return mat; return high(m.register(mat, o)); } } }); return Object.create(ctx, { materials: { value: own } }); };
/** standard material with the tower's own metres (vO), the outward normal in the same axes (vON), uv in metres (vCu), the camera (vCam) and pieces of shader */
export function patched({ ctx, led }, base, { key, uniforms = {}, frag = '', color = '', rough = '', normal = '', phys = '', emis = '', end = '', reg } = {}) {
  const m = new THREE.MeshStandardMaterial(base);
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, led.U, uniforms, { uDull }); const V = 'varying vec3 vO,vON,vCam; varying vec2 vCu;', D = 'uniform float uDull;';
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + V).replace('#include <begin_vertex>', '#include <begin_vertex>\nvO=position;vON=normal;vCu=uv;vCam=cameraPosition-modelMatrix[3].xyz;');
    let f = s.fragmentShader.replace('#include <common>', `#include <common>\n${V}\n${D}\n${LED}\n${frag}`); const at = (n, t, o = '') => { if (t) f = f.replace(`#include <${n}>`, o + `#include <${n}>\n${t}`); };
    at('map_fragment', color); at('roughnessmap_fragment', rough); at('normal_fragment_maps', normal); at('lights_physical_fragment', phys); at('emissivemap_fragment', emis); end = DULL + end; f = f.replace('vec3 totalDiffuse =', end + '\nvec3 totalDiffuse ='); s.fragmentShader = f;
  };
  m.customProgramCacheKey = () => 'cnt:' + key; return ctx.materials.register(m, reg);
}
const v0 = LEG[0] + 60 * D2R, F = (n) => n.toFixed(4), LIN = ([a, b]) => `mix(${F(a)},${F(b)},hh)`;
/** GLSL: the valley a point belongs to. x = distance out along it, y = signed distance to its side, d = its direction */
export const VALLEY = `vec2 cnValley(vec2 p,out vec2 d){vec2 d0=vec2(${F(Math.cos(v0))},${F(Math.sin(v0))}),d1=vec2(-.5*d0.x-.8660254*d0.y,.8660254*d0.x-.5*d0.y),d2=vec2(-.5*d0.x+.8660254*d0.y,-.8660254*d0.x-.5*d0.y);float a=dot(p,d0),b=dot(p,d1),c=dot(p,d2);d=a>b&&a>c?d0:(b>c?d1:d2);return vec2(max(a,max(b,c)),dot(p,vec2(-d.y,d.x)));}\n`;
const CONC = { // everything the concrete looks up is done once, in the colour step; cB = close-up surface for the normal step
  frag: `uniform sampler2D tCon,tConN; vec2 cQ; float cVal;
float cH(float n){return fract(sin(n*12.9898+4.1)*43758.5453);}
// tone of a stack of pours of height w: every one its own, a sharp foot, a soft top; e = size of a screen point in metres
float cPour(float y,float w,float s,float e){float t=y/w,i=floor(t),f=t-i,k=clamp(e/w,.015,1.);return mix(cH(i+s),cH(i+1.+s),smoothstep(1.-k,1.,f));}
float cLine(float d,float w,float e){return clamp((w+e*.5-abs(d))/e,0.,1.)*min(1.,w*2./e);}\n${VALLEY}`,
  color: `{ vec3 N=normalize(vON); float y=vO.y; cQ=abs(N.y)>.8?vO.xz:vec2(vCu.x,y); vec2 fw=fwidth(cQ)+1e-4;
 vec4 A=texture2D(tCon,cQ/2.9),B=texture2D(tCon,cQ*vec2(.0140,.0520)+vec2(.37,.11)),C=texture2D(tCon,cQ*vec2(.115,.0067)+vec2(.71,.23)),D=texture2D(tCon,cQ*vec2(.0067,.0113)+.13),E=texture2D(tCon,cQ*vec2(.093,.193)+vec2(.05,.61));
 float w=(B.b-.5)*1.1+(E.b-.5)*.3+(E.r-.5)*.25,yh=y+2.3*sin(y*.19+1.)+1.4*sin(y*.083),yl=y+w*.35,e=fw.y+.10;                    // the pours are not quite level
 float big=cPour(yh+w,7.3,3.,e+.5),mid=cPour(yl*1.02+1.3*sin(y*.37),2.05,17.,e+.35),small=cPour(yl,.61,41.,e)-.5,f=fract(yl/6.1)*6.1,no=floor(yl/6.1+.5),seam=no==5.||no==8.||no==12.?1.:cH(no*1.7+.3)*.9,str=smoothstep(.6,1.,seam);
 float tone=(big-.5)*.13+(mid-.5)*.06+small*.035*(1.-smoothstep(.2,.8,fw.y))+(B.r-.5)*.30+(E.r-.5)*.19+(D.b-.5)*.24+(B.b-.5)*.12+(E.b-.5)*.07;
 tone*=mix(1.,.6,smoothstep(.08,.5,fw.y));                                                     // from far away the tower is one even grey
 float foot=step(.72,cH(floor(yl/6.1)+7.))*smoothstep(3.6,.0,f); tone-=.13*foot;                                          // damp foot of some pours
 tone+=(C.b-.5)*.10+(C.b-.5)*.20*smoothstep(.30,.62,D.b+.25*C.r);                                         // water has run down in places
 vec3 c=mix(vec3(.298,.270,.229),vec3(.306,.262,.216),clamp(.5+(big-.5)*.35+(D.b-.5)*1.5+foot*.4+(E.b-.5)*.5,0.,1.))*(1.+tone);
 float sl=cLine(f-6.1*step(3.05,f),.022,fw.y),scuff=smoothstep(.45,.62,E.b+(B.r-.5)*.6),brk=smoothstep(.42,.58,B.b*.5+E.r*.5);                  // the seam between two pours, with pale lime smeared below it
 c*=1.-sl*brk*(.08+.42*str); float dn=6.1-f; c*=1.+(.05+.95*str)*scuff*(.14+.12*step(no,5.5))*exp(-dn/(.3+.6*step(no,5.5)))*smoothstep(.0,.04,dn);
 float s2=cLine(fract(yl/1.22+.5)*1.22-.61,.010,fw.y); c*=1.-.10*s2*smoothstep(.45,.6,E.r+B.b*.2);
 c*=1.+(A.g-.5)*mix(1.15,.55,smoothstep(.002,.02,fw.y)); c*=1.+(E.g-.5)*.42+(B.g-.5)*.34;
 float vl=cLine(fract(cQ.x/1.83+.5)*1.83-.915,.008,fw.x); c*=1.-.22*vl*smoothstep(.42,.6,C.g*.4+B.b*.6);                                     // marks of the form's upright boards
 float pt=smoothstep(.755,.77,texture2D(tCon,cQ*vec2(.031,.043)+.57).b*.55+cH(floor(cQ.x*.8+B.b)+floor(cQ.y*1.1)*57.)*.45); c*=1.-.09*pt*(1.-smoothstep(.2,.6,fw.y));     // mended patches
 cVal=0.;
 if(y<334.&&abs(N.y)<.8){ float hh=clamp((y-4.4)/326.,0.,1.); vec2 d,v=cnValley(vO.xz,d); float s=abs(v.y),cr=${LIN(BOX.c)},cw=${LIN(BOX.s)},fr=${LIN(BOX.f)},r=length(vec2(v.x-cr,s-cw)),wet=C.b*.6+E.b*.4;
  if(r<9.){ c*=(1.-.34*exp(-r/(.3+1.*wet))-.14*exp(-r/2.4))*(1.+(C.b-.5)*.34*exp(-r/4.));
   float side=step(s,cw+.02)*step(v.x,fr-.02)*step(cr-.1,v.x); if(side>.5){ float l=texture2D(tCon,vec2(y*.004,vCu.x*.31)).r; c*=1.+(l-.5)*.9*(1.-smoothstep(.1,.5,fw.x)); c*=.96; }
   if(s<${F(BOX.w + .01)}&&v.x>fr-.03){ c=mix(c,vec3(.345,.318,.268)*(1.+tone*.6)*(1.+(A.g-.5)*.8),.75); float j=cLine(fract((y-${F(BOX.bolt0)})/${F(BOX.BOLT)}+.5)*${F(BOX.BOLT)}-${F(BOX.BOLT / 2)},.012,fw.y); c*=1.-.35*j; c*=1.-.5*cLine(s-${F(BOX.w - .04)},.03,fw.x)-.45*smoothstep(.10,.0,s-${F(BOX.g)}); cVal=1.; } }
  float lr=v.x*.5+v.y*.8660254; float ca=cLine(lr-11.5,.022,fw.x)*step(y,164.)*step(0.,v.y)*step(9.,lr); c*=1.-.8*ca; }
 c*=mix(.80,1.,smoothstep(3.,9.,y+w*3.)); diffuseColor.rgb*=c; }`,
  normal: `{ vec3 N=normalize(vON),T=abs(N.y)>.8?vec3(1.,0.,0.):normalize(vec3(-N.z,0.,N.x)),Bt=cross(T,N); vec2 n=texture2D(tConN,cQ/2.9).xy*2.-1.; Bt*=Bt.y<0.?-1.:1.; normal=normalize(normal+(viewMatrix*vec4(T*n.x+Bt*n.y,0.)).xyz*.55); }`,
  emis: `if(uNight>.004){ vec3 N=normalize(vON); totalEmissiveRadiance+=diffuseColor.rgb*cnWash(vO,N); if(vO.y<316.&&vO.y>7.){ vec2 d,v=cnValley(vO.xz,d); float s=abs(v.y),q=max(v.x-7.2,.0); vec2 o=d*(7.4-v.x)-vec2(-d.y,d.x)*v.y; float r=length(o)+.2; totalEmissiveRadiance+=diffuseColor.rgb*cnLed(vO.y,atan(vO.z,vO.x))*uNight*(.10+max(0.,dot(N.xz,o/r)))*.9/(.7+r*r*.35)*smoothstep(7.,20.,vO.y)*smoothstep(316.,312.,vO.y); } }`,
};
export async function materials(kit) {
  kit.ctx = highUp(kit.ctx); const { ctx } = kit, std = (o) => ctx.materials.register(new THREE.MeshStandardMaterial(o)), t = (n) => ctx.assets.texture('cntower/' + n, { aniso: 16 });
  return { concrete: patched(kit, { color: 0xffffff, roughness: .93 }, { key: 'conc', uniforms: { tCon: { value: t('conc.webp') }, tConN: { value: t('conc_n.webp') } }, ...CONC }), white: std({ color: 0xe6e6e2, roughness: .5 }), steel: std({ color: 0x8d9092, roughness: .45, metalness: .6 }), dark: std({ color: 0x2b2d2f, roughness: .7 }), glass: std({ color: 0x2f3d49, roughness: .12, metalness: .2 }) };
}
