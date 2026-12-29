/* The one material of everything at the tower's feet. What a surface is made of comes with its points (aK, see K), so all of it is drawn in very few calls.
   Joints, grain, leaves and water are drawn by the shader and fade out as soon as they are finer than a screen point. Glass shows a simple lit hall behind it (a box each storey, found by following the line of sight).
   aO: how open to the sky a point is (canopy, foot of a wall); it dims the light of the sky only, sunshine has real shadows. */
import * as THREE from 'three';
import { LEG, GRADE } from './measure.js';
export const K = { precast: 0, paver: 1, granite: 2, white: 3, dark: 4, steel: 5, leaf: 6, seam: 7, globe: 8, roof: 9, soffit: 10, water: 11, raw: 12, wood: 13, glass: 14, louvre: 15, tread: 16, soil: 17, glow: 18, bush: 19, crown: 20 };
/** small repeating texture, made here: r soft stains, g fine grain, b leaves (light tips, dark gaps), a grain of middle size */
function grain(n = 256) {
  let s = 7; const rnd = () => (s = Math.imul(s ^ s >>> 15, 2246822519) + 0x9e3779b9 | 0, ((s ^ s >>> 13) >>> 0) / 4294967296), out = new Uint8Array(n * n * 4);
  const noise = (cells) => { const g = Float32Array.from({ length: cells * cells }, rnd), k = cells / n; return (x, y) => { const u = x * k, v = y * k, i = u | 0, j = v | 0, a = u - i, b = v - j, p = a * a * (3 - 2 * a), q = b * b * (3 - 2 * b), I = (i + 1) % cells, J = (j + 1) % cells; return (g[j * cells + i] * (1 - p) + g[j * cells + I] * p) * (1 - q) + (g[J * cells + i] * (1 - p) + g[J * cells + I] * p) * q; }; };
  const f = [4, 8, 16, 32, 64].map(noise), m = [32, 64, 128].map(noise), L = Array.from({ length: 900 }, () => [rnd() * n, rnd() * n, rnd() * 6.283, 5 + rnd() * 5, rnd()]), leaf = new Float32Array(n * n).fill(.08);
  for (const [x, y, a, l, t] of L) { const c = Math.cos(a), q = Math.sin(a), r = Math.ceil(l); for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) { const u = (i * c + j * q) / l, v = (-i * q + j * c) / (l * .42), d = u * u + v * v; if (d < 1) leaf[((y + j + n | 0) % n) * n + (x + i + n | 0) % n] = (.35 + .6 * t) * (1 - .55 * d) * (Math.abs(v) < .12 ? .8 : 1) + .06 * u; } }
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const o = (y * n + x) * 4; let a = 0, w = .5; for (const q of f) { a += q(x, y) * w; w *= .55; } out[o] = a / 1.055 * 255; out[o + 1] = rnd() * 255; out[o + 2] = leaf[y * n + x] * 255; out[o + 3] = (m[0](x, y) * .5 + m[1](x, y) * .3 + m[2](x, y) * .2) * 255; }
  const t = new THREE.DataTexture(out, n, n, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t;
}
const PARS = `uniform sampler2D cbT; uniform float cbNight,cbTime; varying vec3 cbW,cbN; varying vec2 cbU; varying float cbO,cbK; uniform vec2 cbAxis;
float cbUp=1.; float cbBump,cbRough,cbMetal,cbSpec,cbF0; vec3 cbGlow;
float cbH(vec2 p){p=fract(p*vec2(.1031,.1130));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x*17.13);}
// a line of width w at distance d, never thinner than a screen point e but then paler
float cbL(float d,float w,float e){return clamp((w+e*.5-abs(d))/e,0.,1.)*min(1.,w*2./e);}
float cbRep(float x,float p){return (fract(x/p+.5)-.5)*p;}
/** the hall behind a pane: P = point on the glass (along, height above the hall's lowest floor), V = line of sight (along, up, inward), S = storey height */
vec3 cbHall(vec2 P,vec3 V,float S,float night){
 float D=7.5,i=floor(P.y/S),f=P.y-i*S; float tz=D/max(V.z,.02),ty=V.y>0.?(S-.45-f)/max(V.y,1e-3):-f/min(V.y,-1e-3),t=min(tz,max(ty,0.)); vec3 q=vec3(P.x+V.x*t,f+V.y*t,V.z*t);
 float day=exp(-q.z*.30),px=t*.0025+.02; vec3 warm=mix(vec3(1.,.90,.78),vec3(1.,.74,.46),night),c; float lamp=0.;
 if(tz<=ty){ float b=floor(q.x/2.6),h=cbH(vec2(b,i+3.)),g=abs(cbRep(q.x,2.6)); c=mix(vec3(.30,.27,.23),vec3(.50,.47,.42),h); c=mix(c,vec3(.10,.10,.11),step(.72,h)*step(q.y,3.1)*step(g,1.05)); c*=1.-.45*smoothstep(1.24,1.3,g)*.6; c*=.55+.45*smoothstep(0.,1.2,q.y); lamp=.35*step(.35,h)*exp(-abs(q.y-S+.8)*1.3); }
 else if(V.y>0.){ vec2 g=vec2(cbRep(q.x,1.8),cbRep(q.z-.9,1.8)); c=vec3(.52,.51,.49); c*=1.-.25*cbL(abs(g.x)-.9,.02,px); lamp=(1.-smoothstep(.10,.10+px*2.,length(g)))*7.; }
 else { vec2 g=vec2(cbRep(q.x,1.2),cbRep(q.z,1.2)); c=vec3(.24,.23,.215)*(1.-.18*(1.-smoothstep(3.,8.,t))*max(cbL(abs(g.x)-.6,.01,px),cbL(abs(g.y)-.6,.01,px))); c*=1.+.5*exp(-q.z*.5); }
 // a row of round columns a few steps behind the glass
 { float s=3.4/max(V.z,.02); if(s<t){ float x=P.x+V.x*s,w=abs(cbRep(x,6.)); float m=1.-smoothstep(.24,.24+px,w); c=mix(c,vec3(.42,.41,.39)*(1.-.55*w/.25),m); lamp*=1.-m; } }
 return c*(day*mix(.05,.02,night)+warm*mix(.018,.42,night))+warm*lamp*mix(.012,.20,night); }
`;
const COLOR = `{ int k=int(cbK+.02); vec3 N=normalize(cbN); vec2 q=cbU,fw=fwidth(q)+1e-4; float e=max(fw.x,fw.y),fine=1.-smoothstep(.004,.03,e),mid=1.-smoothstep(.02,.16,e); vec3 c=vec3(.4);
 cbBump=0.; cbRough=.85; cbMetal=0.; cbSpec=1.; cbF0=.04; cbGlow=vec3(0.);
 vec2 W=abs(N.y)>.7?cbW.xz:vec2(abs(N.x)>abs(N.z)?cbW.z:cbW.x,cbW.y); vec4 A=texture2D(cbT,W*.9),B=texture2D(cbT,W*.071+.31),G=texture2D(cbT,W*.23+.6);
 if(k==0){ float j=max(cbL(cbRep(q.x,2.4)-1.2*sign(cbRep(q.x,2.4)),.008,fw.x),cbL(cbRep(q.y-8.6,2.6)-1.3*sign(cbRep(q.y-8.6,2.6)),.008,fw.y)); float h=cbH(floor(vec2(q.x/2.4+.5+.5,(q.y-8.6)/2.6+.5+.5))+3.); vec4 R=texture2D(cbT,vec2(q.x*.31,q.y*.022));
  c=vec3(.385,.345,.285)*(.88+.22*h)*(.80+.40*B.r)*(.90+.2*A.a)*(1.+(A.g-.5)*.22*fine); c*=1.-.30*smoothstep(.45,.75,R.r)*smoothstep(3.5,.0,11.6-q.y)-.22*smoothstep(1.2,.0,q.y-5.9); float bd=cbL(cbRep(q.y,.20),.004,fw.y),th=1.-smoothstep(.022,.03+e,length(vec2(cbRep(q.x-.6,1.2),cbRep(q.y-7.9,1.3)))); c*=1.-.20*bd-.5*th*mid; c*=1.-.30*smoothstep(.52,.70,texture2D(cbT,vec2(q.x*.11+.3,q.y*.012)).r); c*=1.-.72*j; cbBump=-j*.008-bd*.002+A.a*.0012; cbRough=.9; }
 else if(k==1){ vec2 p=mat2(.954,.302,-.302,.954)*cbW.xz,fp=fwidth(p)+1e-4; float ep=max(fp.x,fp.y); vec2 b=vec2(cbRep(p.x,4.8),cbRep(p.y,9.6)); float bs=max(cbL(b.x,.3,ep),cbL(b.y,.15,ep));
  float row=floor(p.y/.3),sh=mod(row,2.)*.3; vec2 id=vec2(floor((p.x+sh)/.6),row),g=vec2(cbRep(p.x+sh-.3,.6),cbRep(p.y-.15,.3)); float h=cbH(id+17.),h2=cbH(id*1.7+5.),far=1.-smoothstep(.10,.45,ep);
  float jx=.3-abs(g.x),jy=.15-abs(g.y),j=max(cbL(jx,.004,ep),cbL(jy,.004,ep));
  c=mix(vec3(.205,.197,.184),vec3(.245,.222,.196),h2)*(1.+(h-.5)*.30*far); c=mix(c,vec3(.105,.106,.110)*(1.+(h-.5)*.3*far),bs);
  c*=.66+.68*B.r; c*=.84+.32*G.a; c*=1.-.22*smoothstep(.55,.75,texture2D(cbT,cbW.xz*.021+.7).r+.25*(G.r-.5)); c*=1.+(A.g-.5)*.34*fine; c*=1.-.55*j; vec2 gi=floor(cbW.xz*1.6),gp=fract(cbW.xz*1.6)-.5-.6*(vec2(cbH(gi),cbH(gi+9.))-.5); float gr=length(gp)+.10*(A.a-.5); c*=1.-.40*step(.62,cbH(gi+31.))*(1.-smoothstep(.022,.032,gr))*mid; cbBump=A.a*.0008+(h-.5)*.0010*far; cbRough=mix(.82,.62,bs)-.08*G.r; }
 else if(k==2||k==16){ float j=cbL(cbRep(q.x,1.5)-.75*sign(cbRep(q.x,1.5)),.005,fw.x); c=vec3(.262,.252,.238)*(.80+.40*B.r)*(1.+(cbH(vec2(floor(q.x/1.5+.5),floor(W.y*.0)+7.))-.5)*.14); c*=1.+(A.g-.5)*.22*fine+(A.a-.5)*.14; c*=1.-.5*j; cbBump=-j*.004; cbRough=.72;
  if(k==16){ float s=cbL(q.y-.055,.022,fw.y); c=mix(c,vec3(.035),s*.92); c*=1.-.35*smoothstep(.40,.50,q.y); } }
 else if(k==3){ float j=cbL(cbRep(q.x,1.5)-.75*sign(cbRep(q.x,1.5)),.006,fw.x); c=vec3(.56,.56,.545)*(.90+.18*B.r); c*=1.-.12*smoothstep(.45,.75,texture2D(cbT,vec2(q.x*.7,q.y*.05)).r); c*=1.-.45*j; cbBump=-j*.004; cbRough=.42; }
 else if(k==4){ c=vec3(.040,.042,.045); cbRough=.5; cbMetal=0.; }
 else if(k==5){ c=vec3(.50,.50,.49)*(.94+.12*A.g*fine); cbRough=.34; cbMetal=.9; }
 else if(k==6||k==19||k==20){ vec2 w=cbW.xz+cbW.y*vec2(.21,.26); vec4 L=texture2D(cbT,w*.95),M=texture2D(cbT,w.yx*.41+.2); float l=max(L.b*.9,M.b*.75),s=B.r; l=mix(.34,l,1.-smoothstep(.02,.10,e)*.8);
  c=mix(vec3(.014,.022,.008),mix(vec3(.050,.086,.024),vec3(.090,.112,.034),s),l*l*1.6); cbBump=l*.012;
  if(k!=6){ float v=clamp(q.y,0.,1.); c*=mix(.40,1.12,v)*(.80+.4*q.x); if(k==20){ float g=abs(dot(N,normalize(cbW+vec3(cbAxis.x,0.,cbAxis.y)-cameraPosition))); if(max(L.b,texture2D(cbT,w.yx*1.7).b)<.86-g*.95) discard; c*=2.3; } }      // the edge of a tree's crown is ragged
  cbRough=.75; cbSpec=.5; }
 else if(k==7){ float r=cbRep(q.x,.42),j=cbL(r,.016,fw.x); c=vec3(.330,.312,.282)*(.84+.3*B.r)*(1.+.35*j*step(0.,r)-.45*cbL(r+.03,.016,fw.x)); cbBump=.02*(1.-smoothstep(.010,.03,abs(r)))*mid; cbRough=.62; cbMetal=0.; }
 else if(k==8){ c=vec3(.80,.79,.76); cbRough=.25; cbGlow=vec3(1.,.80,.56)*3.4*cbNight; }
 else if(k==9){ vec2 g=vec2(cbRep(cbW.x,.9),cbRep(cbW.z,.9)); float j=max(cbL(.45-abs(g.x),.006,e),cbL(.45-abs(g.y),.006,e)); c=vec3(.33,.325,.31)*(.8+.4*B.r)*(.9+.2*A.a)*(1.-.4*j); cbBump=-j*.004; }
 else if(k==10){ vec2 g=vec2(cbRep(q.x,1.5),cbRep(q.y,3.)); float j=max(cbL(.75-abs(g.x),.008,fw.x),cbL(1.5-abs(g.y),.008,fw.y)); vec2 d=vec2(cbRep(q.x-.75,3.),cbRep(q.y-1.5,3.)); float l=length(d),r=1.-smoothstep(.11,.11+e*1.5,l),rim=1.-smoothstep(.15,.15+e*1.5,l);
  c=vec3(.70,.70,.68)*(.94+.1*B.r)*(1.-.5*j); c=mix(c,vec3(.35),rim); cbRough=.5; cbGlow=vec3(1.,.82,.60)*(r*(.55+7.*cbNight)); }
 else if(k==11){ float ca=1.-abs(texture2D(cbT,cbW.xz*.42+cbTime*.012).a+texture2D(cbT,cbW.zx*.36-cbTime*.010).a-1.)*5.; c=vec3(.25,.345,.35)*(.85+.3*B.r)*(1.+.55*max(ca,0.)*mid)*(1.-.30*cbL(.6-abs(cbRep(cbW.x+cbW.z*.3,1.2)),.03,e)); cbRough=.05; cbF0=.022; }
 else if(k==12){ vec4 R=texture2D(cbT,vec2(q.x*.23,q.y*.02)); c=vec3(.305,.276,.236)*(.78+.44*B.r)*(.88+.24*A.a)*(1.+(A.g-.5)*.3*fine); c*=1.-.25*smoothstep(.5,.75,R.r); cbBump=A.a*.0015; cbRough=.93; }
 else if(k==13){ float r=cbRep(q.x,.115),j=cbL(.0575-abs(r),.006,fw.x); vec4 R=texture2D(cbT,vec2(q.x*2.1,q.y*.12)); c=vec3(.20,.125,.072)*(.7+.6*R.r)*(1.-.8*j); cbBump=-j*.006; cbRough=.7; }
 else if(k==15){ float r=fract(q.y/.16),f=1.-smoothstep(.03,.10,fw.y); c=vec3(.20,.205,.21)*mix(.62,.35+.65*r,f); cbBump=.03*r*f; cbRough=.5; cbMetal=.4; }
 else if(k==17){ c=vec3(.052,.042,.032)*(.6+.8*A.a); cbRough=.95; }
 else if(k==18){ c=vec3(.7); cbGlow=vec3(1.,.80,.55)*(.25+3.*cbNight); }
 else { float H=fract(cbK)*100.; vec3 T=normalize(vec3(N.z,0.,-N.x)),V=normalize(cbW+vec3(cbAxis.x,0.,cbAxis.y)-cameraPosition),R=reflect(V,N);        // glass
  float m=cbL(cbRep(q.x,1.5),.045,fw.x); vec3 v=vec3(dot(V,T),V.y,max(-dot(V,N),.02)); c=vec3(0.); vec3 hall=cbHall(vec2(dot(cbW,T),q.y),v,H,cbNight);
  float slab=1.-smoothstep(.40,.42,abs(mod(q.y+.42,H)-.42)); slab*=step(1.,q.y); hall=mix(hall,vec3(.030,.034,.038)*(1.-.6*cbNight),slab);
  float p=cbH(vec2(floor(q.x/1.5),floor(q.y/2.7)+3.)); cbGlow=mix(hall*vec3(.86,.93,.91),vec3(.02),m); cbRough=.035+.02*p; cbF0=.42;
  float sky=texture2D(cbT,vec2(atan(R.z,R.x)*.35+p*.004,.37)).r; float up=smoothstep(sky*.30-.03,sky*.30+.03,R.y); cbSpec=R.y<0.?.84:1.; cbUp=up; }
 diffuseColor.rgb*=c; }`;
const NORMAL = `{ int k=int(cbK+.02); if(k==11){ vec2 p=cbW.xz; float f=1./(1.+length(vViewPosition)*.05); vec2 g=(texture2D(cbT,p*.30+cbTime*vec2(.011,.007)).ra+texture2D(cbT,p.yx*.47-cbTime*vec2(.008,.013)).ar-1.)*.13*f; normal=normalize((viewMatrix*vec4(g.x,1.,g.y,0.)).xyz); }
 else if(k!=14){ vec3 X=dFdx(-vViewPosition),Y=dFdy(-vViewPosition),r1=cross(Y,normal),r2=cross(normal,X); float d=dot(X,r1),hx=dFdx(cbBump),hy=dFdy(cbBump),s=k==6||k>18?1.:smoothstep(.09,.012,length(X)+length(Y)); vec3 g=sign(d)*(hx*r1+hy*r2)/max(abs(d),1e-12); normal=normalize(normal-g*min(1.,(k==6||k>18?1.6:.8)/max(length(g),1e-6))*s); } }`;
// the tower standing in the pool's mirror: follow the mirrored line of sight up along the legs
const END = `{ float amb=cbO; if(int(cbK+.02)==11){ vec3 V=normalize(cbW+vec3(cbAxis.x,0.,cbAxis.y)-cameraPosition),n=(vec4(normal,0.)*viewMatrix).xyz,R=reflect(V,normalize(mix(vec3(0.,1.,0.),n,1.4))); R.y=max(R.y,.02); float hit=0.; float t=.8; for(int i=1;i<=30;i++){ t=t*1.09+.35; vec3 p=cbW+R*t; float h=p.y-${GRADE.toFixed(1)}; if(h>200.)break; float r=length(p.xz),a=atan(p.z,p.x)-${LEG[0].toFixed(5)}; a=abs(mod(a+1.0471976,2.0943951)-1.0471976); float rt=10.5+20.6*pow(max(0.,1.-h/331.),1.62); hit=max(hit,smoothstep(4.2,2.9,r*sin(a))*step(cos(a),1.)*step(0.,cos(a))*smoothstep(rt+1.2,rt-1.2,r*cos(a))+smoothstep(9.6,7.8,r)); if(hit>.99)break; }
  hit=min(hit,1.); reflectedLight.indirectSpecular=mix(reflectedLight.indirectSpecular,reflectedLight.indirectSpecular*vec3(.60,.54,.46),hit); amb=mix(amb,1.,.5); }
 if(int(cbK+.02)>=14&&fract(cbK)>.01){ vec3 i=reflectedLight.indirectSpecular; reflectedLight.indirectSpecular=mix(dot(i,vec3(.25,.55,.2))*vec3(.56,.60,.64),i,cbUp); }      // below the skyline a pane mirrors houses and paving, not the pale haze of the sky's picture
 reflectedLight.indirectDiffuse*=amb; reflectedLight.indirectSpecular*=cbSpec*mix(.35,1.,amb); }`;
export function baseMaterial(ctx, axis) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 1 }), E = ctx.env.uniforms, U = { cbT: { value: grain() }, cbNight: E.uNight, cbTime: E.uTime, cbAxis: { value: new THREE.Vector2(...axis) } }; m.name = 'cntower-base';
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U); const V = 'varying vec3 cbW,cbN; varying vec2 cbU; varying float cbO,cbK;';
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nattribute float aK,aO; ${V}`).replace('#include <begin_vertex>', '#include <begin_vertex>\ncbW=position;cbN=normal;cbU=uv;cbO=aO;cbK=aK;');
    let f = s.fragmentShader.replace('#include <common>', `#include <common>\n${PARS}`); const at = (n, t) => { f = f.replace(`#include <${n}>`, `#include <${n}>\n${t}`); };
    at('map_fragment', COLOR); at('roughnessmap_fragment', 'roughnessFactor=cbRough;'); at('metalnessmap_fragment', 'metalnessFactor=cbMetal;'); at('normal_fragment_maps', NORMAL); at('lights_physical_fragment', 'material.specularColor=vec3(cbF0);material.specularColorBlended=mix(material.specularColor,diffuseColor.rgb,metalnessFactor);'); at('emissivemap_fragment', 'totalEmissiveRadiance+=cbGlow;');
    s.fragmentShader = f.replace('vec3 totalDiffuse =', END + '\nvec3 totalDiffuse =');
  };
  m.customProgramCacheKey = () => 'cnt:base'; return ctx.materials.register(m);
}
