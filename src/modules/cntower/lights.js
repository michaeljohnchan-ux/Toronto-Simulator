/* The night lighting: the programme of colours, what the other parts' shaders read of it, and the lamps themselves.
   In a part's material (own onBeforeCompile, before ctx.materials.register): Object.assign(shader.uniforms, kit.led.U); put GLSL_LED after '#include <common>'; add to totalEmissiveRadiance after '#include <emissivemap_fragment>'.
   Heights and angles are the tower's own metres: y above the lake, a = atan(z, x). All functions are cheap (no loops, one hash at most).
     vec3 cnLed(float y, float a)    colour of the show at that place, linear, about 0..1, NOT times uNight. LED tubes in the lift shafts: cnLed * uNight * .4..0.5 (above .7 the tone curve turns red into salmon and blue into sky blue), a tenth of that on the frame beside them
     vec3 cnPod(float y, float a)    the pod's own colour, the same scale. Lit radome: cnPod * uNight * 1.2..1.8 with a slight ripple round it (about 72 lamps); the glowing panels above it .7
     vec3 cnWash(vec3 pos, vec3 n)   light that falls on a painted or concrete surface at night, uNight INCLUDED: totalEmissiveRadiance += diffuseColor.rgb * cnWash(pos, n). pos = tower metres, n = outward normal in the same axes (not view space).
                                     Below the pod roof: warm grey city light, brighter from the west. Round the roof's edge: the warm lamps that stand there. Pod roof to tip: the coloured floods on the roof, below the SkyPod and on each step of the mast
     vec3 cnFlood(vec3 pos, vec3 n, float y0, float h)   one ring of coloured floods at height y0 shining up the wall: strong beams at the foot that merge and fall to a third after about h metres. Same use as cnWash; for a ledge cnWash does not know
   The first hour of every evening is blue over red, as in the photo of September 2020. For a look at one programme: ?cnled=red|canada|blue|orange|white|show */
import * as THREE from 'three';
import { LEG } from './measure.js';
const col = (h) => new THREE.Color(h), P = (a, b, pod, { split = [170, 120], wave = .1, speed = .02, spark = 0, sharp = 0, gain = 1 } = {}) => ({ a: col(a), b: col(b), pod: col(pod), v: [wave, speed, spark, sharp, gain, ...split] });
// a, b = foot and top of the lift shafts (b also washes everything above the pod), pod; split = height where a turns into b, and over how many metres to each side. Blue is as photographed in September 2020: red to 250 m, blue from 270 m
const CALM = { red: P(0xff2a10, 0xff0a1e, 0xff3020), canada: P(0xff1208, 0xffe6dc, 0xff2418, { wave: .25 }), blue: P(0xff0a10, 0x2a18ff, 0x1078ff, { split: [261, 13], wave: 0 }), orange: P(0xff0c14, 0xff4a18, 0xff7a1c), white: P(0xffd9bc, 0xfff0e2, 0xffe2c8) };
const ORDER = ['red', 'red', 'red', 'canada', 'red', 'red', 'blue', 'red', 'red', 'orange', 'red', 'canada', 'white'], HOLD = 150, SHOW_S = 60;
const S = (wave, speed, spark, sharp, gain) => ({ wave, speed, spark, sharp, gain }), SHOW = [P(0xff0a08, 0x300004, 0xffe6dc, S(1, .35, .3, .6, 1.25)), P(0xffe6dc, 0x1828ff, 0xff1a10, S(1, .3, .6, .7, 1.15)), P(0xff1a10, 0xffb080, 0xff5030, S(1, .22, .8, .2, 1.2)), P(0xff0a08, 0xffe6dc, 0xff1a10, S(1, .5, .4, 1, 1.25))];
export const GLSL_LED = /* glsl */`
uniform vec3 uLA,uLB,uLC; uniform vec4 uLW,uLX; uniform float uNight,uTime; // uLW: share of the wave, its phase, sparks, sharpness  uLX: gain, height and half width of the change from A to B
float cnHash(vec2 p){p=fract(p*vec2(.1031,.1030));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x);}
vec3 cnLed(float y,float a){float g=smoothstep(uLX.y-uLX.z,uLX.y+uLX.z,y),w=.5+.5*sin(6.2831853*(y*.0052-uLW.y));w=mix(w,smoothstep(.4,.6,w),uLW.w);vec3 c=mix(uLA,uLB,mix(g,w,uLW.x));
 float s=uLW.z>.01?step(.97,cnHash(floor(vec2(y*.33,a*8.))+floor(uTime*8.)))*uLW.z:0.;return mix(c,vec3(1.5),s)*uLX.x;}
vec3 cnPod(float y,float a){vec3 c=uLC;c.g+=c.b*max(1.-c.r,0.)*1.1*smoothstep(345.6,346.4,y);return c*uLX.x;} // the panels above the radome shift from blue to cyan
vec3 cnFlood(vec3 p,vec3 n,float y0,float h){float d=max(p.y-y0,0.),b=.5+.5*cos(atan(p.z,p.x)*6.+1.9);b*=b;return cnLed(max(p.y,366.),0.)*uNight*step(y0,p.y)*(.3+.7*exp(-d/h))*(1.+1.1*(b-.38)*exp(-d/(h*.6)))*(.5+.5*clamp(1.-n.y,0.,1.));}
vec3 cnWash(vec3 p,vec3 n){
 float r=dot(p.xz,p.xz),e=p.y-366.5; vec3 warm=vec3(1.,.74,.44)*uNight*smoothstep(20.,270.,r)*step(r,330.)*2.6/(1.+e*e*.35);
 if(p.y<364.5){float s=max(.5+.5*dot(n.xz,vec2(-.906,.423)),0.);return vec3(1.,.92,.83)*uNight*(.03+.24*s*s*s+.05*max(-n.y,0.))*mix(1.2,.9,smoothstep(10.,330.,p.y))+vec3(1.,.82,.74)*uNight*.16*smoothstep(322.,334.,p.y)*step(p.y,342.)*step(r,240.)+warm*step(355.,p.y);}
 float y0=p.y<443.?364.5:p.y<492.?449.:p.y<510.?493.:510.,h=p.y<443.?70.:p.y<492.?15.:7.;vec3 up=p.y<442.8?vec3(0.):p.y<449.?cnLed(p.y,0.)*uNight*(.35+.65*max(-n.y,0.)):vec3(0.);
 return vec3(.08,.072,.065)*uNight+.85*(up+cnFlood(p,n,y0,h))*mix(1.,.25,smoothstep(518.,532.,p.y))+warm;}
`;
export function led(ctx) {
  const env = ctx.env, c0 = CALM.red, v = c0.v.slice(), want = new URLSearchParams(globalThis.location?.search || '').get('cnled');
  const U = { uLA: { value: c0.a.clone() }, uLB: { value: c0.b.clone() }, uLC: { value: c0.pod.clone() }, uLW: { value: new THREE.Vector4() }, uLX: { value: new THREE.Vector4(1, 170, 120, 0) }, uNight: env.uniforms.uNight, uTime: env.uniforms.uTime };
  let t = 0, phase = 0, show = 0, hour = Math.floor(env.time), first = true;
  return {
    U, get show() { return show > 0; },
    update(dt) {
      const h = Math.floor(env.time); if (h !== hour) { const d = Math.abs(env.time - hour - 1); hour = h; if (d < .1 || d > 22.9) show = SHOW_S; }       // the clock ran past a full hour (not: was set to another time)
      t += dt; show = Math.max(0, show - dt); const on = show > 0 || want === 'show', p = on ? SHOW[Math.floor(t / 15) % SHOW.length] : CALM[want] || (env.time > 12 && env.sunDir.y > -.24 && env.night > .3 ? CALM.blue : 0) || CALM[ORDER[Math.floor(t / HOLD) % ORDER.length]], k = first ? 1 : 1 - Math.exp(-dt / (on ? .8 : 7)); first = false;
      U.uLA.value.lerp(p.a, k); U.uLB.value.lerp(p.b, k); U.uLC.value.lerp(p.pod, k); for (let i = 0; i < 7; i++) v[i] += (p.v[i] - v[i]) * k;
      phase = (phase + dt * v[1]) % 1000; U.uLW.value.set(v[0], phase, v[2], v[3]); U.uLX.value.set(v[4], v[5], v[6], 0);
    },
  };
}

/* The lamps: one draw of upright squares, each as large on the screen as its lamp and its glare. A lamp hidden behind the tower is found from the tower's own round outline, not from the picture, so its glare goes out as a whole.
   kind 0 steady at night   1 white flash, 40 a minute, at night   2 red, slow pulse, 30 a minute, at night   3 flood with a star of short rays   4 glow of the show on the haze (size = metres) */
const RED = [1, .07, .035], WHITE = [1, .95, .9], WARM = [1, .74, .45];
function lamps() {
  const L = [], ring = (n, r, y, a0, c, k, size, power, glare) => { for (let i = 0; i < n; i++) { const a = a0 + i / n * Math.PI * 2; L.push([Math.cos(a) * r, y, Math.sin(a) * r, ...c, k, size, power, glare]); } };
  L.push([0, 555, 0, 1, .93, 1, 1, .5, 60, 1.6], [0, 555, 0, 1, .82, .9, 0, .45, 9, .8]); for (let y = 547.4; y < 553.8; y += .7) ring(1, .15, y, y * 2, [1, .05, .07], 0, .62, 1.3, .3);        // the tip: white over a red tube
  ring(3, 2.65, 510.5, .5, RED, 2, .3, 6, .6); ring(3, 3.75, 493, 1.2, RED, 2, .3, 6, .6);                                                  // ledges of the mast
  ring(3, 7, 449.75, LEG[0] + .5, RED, 2, .3, 5, .5);                         // SkyPod: red on the posts upper.js stands there
  for (const [d0, n, w] of [[188, 4, 6.5], [221, 5, 5], [262, 7, 5.5], [300, 4, 7], [336, 3, 5], [20, 3, 8], [68, 5, 5.5], [118, 3, 6], [150, 2, 4]]) for (let i = 0; i < n; i++) { const d = d0 + (i - (n - 1) / 2) * w + 2 * Math.sin(d0 + i * 5.3), a = d * Math.PI / 180, r = 16.2 + .4 * Math.sin(d * 1.7); L.push([Math.cos(a) * r, 366 + .5 * Math.sin(d * 2.9), Math.sin(a) * r, ...WARM, 3, .6 + .15 * Math.sin(d), 17 + 10 * Math.sin(d * 2.4), 1.3]); }      // floods in uneven groups on the roof's edge
  for (const [d, p] of [[231, 7], [233.2, 5], [207, 3], [68, 5], [70.5, 6], [318, 3.5]]) { const a = d * Math.PI / 180; L.push([Math.cos(a) * 23.45, 352.4, Math.sin(a) * 23.45, .95, 1, .92, 0, .18, p, .3]); }                                   // a few work lamps in the window band
  for (const d of [115, 291]) { const a = d * Math.PI / 180; L.push([Math.cos(a) * 9.6, 335.4, Math.sin(a) * 9.6, .93, .96, 1, 0, d === 115 ? .55 : .3, d === 115 ? 14 : 3, .6]); }                                                         // under the pod
  L.push([0, 347, 0, 1, 1, 1, 4, 62, .03, 0], [0, 366, 0, ...WARM, 4, 34, .035, 0]); return L;
}
const VS = /* glsl */`attribute vec3 aAt,aCol; attribute vec4 aK; uniform vec3 uLC; uniform vec4 uLX,uView; uniform float uNight,uTime,uAsp; varying vec3 vC; varying vec4 vQ; varying vec2 vS; flat varying float vK;
#include <common>
#include <fog_pars_vertex>
/* 1 = seen past a post of radius r between heights y0 and y1 */
float past(vec3 a,vec3 d,float r,float y0,float y1){ float iy=1./(abs(d.y)<1e-4?1e-4:d.y),p=(y0-a.y)*iy,q=(y1-a.y)*iy,s=max(min(p,q),0.),e=min(max(p,q),1.); if(s>=e) return 1.; float t=clamp(-dot(a.xz,d.xz)/max(dot(d.xz,d.xz),1e-4),s,e); return smoothstep(r-.35,r+.15,length(a.xz+d.xz*t)); }
void main(){ vK=aK.x; vec3 transformed=aAt; 
 #include <project_vertex>
 float d=length(mvPosition.xyz),px=uView.y/d; vec3 C=(vec4(-mvPosition.xyz,0.)*viewMatrix).xyz; /* lamp to eye */
 #include <fog_vertex>
 float on=smoothstep(.25,.6,uNight),f=fract(uTime*(vK<1.5?.6667:.5)); vC=aCol; vQ=vec4(0.); vS=vec2(0.);
 if(vK>3.5){ if(aCol.b>.9) vC=uLC*uLX.x; vC*=aK.z*uNight*(1.+uView.z*5.); gl_Position=projectionMatrix*(mvPosition+vec4(position.xy*aK.y,0.,0.)); vS=position.xy; if(uNight<.02) gl_Position=vec4(2.,2.,2.,1.); return; }
 float a=aK.z; if(vK>.5&&vK<1.5) a*=(exp(-f*f*900.)+exp(-(f-.09)*(f-.09)*1600.)*.7)*mix(.55,1.,uNight); else a*=on; if(vK>.5&&vK<1.5) a*=on; if(vK>1.5&&vK<2.5) a*=.12+.88*pow(.5+.5*cos(f*6.2831853),1.6);
 float v=past(aAt,C,15.9,355.,365.8)*past(aAt,C,23.1,338.,355.2)*past(aAt,C,7.,200.,331.)*past(aAt,C,5.2,365.8,443.)*past(aAt,C,6.8,443.5,448.6)*past(aAt,C,3.55,451.,491.)*past(aAt,C,2.45,494.8,508.5); if(vK==0.&&aAt.y<336.5) v=past(aAt,C,8.2,200.,333.)*past(aAt,C,15.,338.,365.); a*=v;
 float q=aK.y*px,rc=max(q,uView.x*1.05),k=q/rc; /* smaller than a point on the screen: as large as one, and dimmer, though never quite as dim as it should be */
 a*=mix(k*k,k,.55); float gl=aK.w*uView.y*.011*(1.+uView.z*2.)*clamp(pow(a*.1,.35),.35,1.4); float R=max(rc*2.2,gl); R=min(R,uView.w*.16);
 vC*=a; vQ=vec4(R/rc,R/max(R*.07,rc*.9),min(1.,a*.08)*(vK>2.5?1.:.8),0.); vS=position.xy; float w=aAt.x*3.1+aAt.z*1.7; vec4 c=projectionMatrix*mvPosition,n=projectionMatrix*vec4(mvPosition.xyz*(1.-min(9.,d*.25)/d),1.);
 c.xy+=position.xy*R*2./vec2(uView.w*uAsp,uView.w)*c.w; c.z=n.z/n.w*c.w; gl_Position=a<.004?vec4(2.,2.,2.,1.):c; }`;
const FS = /* glsl */`varying vec3 vC; varying vec4 vQ; varying vec2 vS; flat varying float vK;
#include <common>
#include <fog_pars_fragment>
void main(){ vec3 outgoingLight; vec4 diffuseColor=vec4(1.); float r=length(vS),e=max(1.-r,0.); if(vK>3.5){ outgoingLight=vC*e*e*(1.-r*.4); } else { float c=r*vQ.x,h=r*vQ.y; float g=exp(-c*c*1.1)+vQ.z*.16*e*e*e/(1.+h*h*.8);
  if(vK>2.5){ vec2 p=vS*mat2(.5736,.8192,-.8192,.5736); float s=0.; for(int i=0;i<3;i++){ s+=exp(-abs(p.y)*vQ.x*1.3)*max(0.,1.-abs(p.x)*(i==0?1.:1.8)); p=mat2(.5,.866,-.866,.5)*p; } g+=s*s*.07*vQ.z*e; }
  outgoingLight=vC*g; }
 #include <opaque_fragment>
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 #include <fog_fragment>
}`;
export const Y = 340;
export function build({ ctx, led }) {
  const L = lamps(), n = L.length, g = new THREE.InstancedBufferGeometry(), at = (o, w) => new THREE.InstancedBufferAttribute(Float32Array.from(L.flatMap(l => l.slice(o, o + w))), w);
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('aAt', at(0, 3)); g.setAttribute('aCol', at(3, 3)); g.setAttribute('aK', at(6, 4)); g.instanceCount = n; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 440, 0), 190);
  const uView = { value: new THREE.Vector4(1, 900, 0, 1080) }, uAsp = { value: 1.78 }, m = ctx.materials.register(new THREE.ShaderMaterial({ name: 'cnLamps', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { ...led.U, uView, uAsp }, vertexShader: VS, fragmentShader: FS }), { shadows: false, lights: false });
  const o = new THREE.Mesh(g, m), size = new THREE.Vector2(); o.renderOrder = 1050; o.castShadow = o.receiveShadow = false; o.userData.noAO = true;
  // sizes are in points of the picture being drawn, which may be smaller than the screen. uView: points per CSS pixel, points per metre at 1 m, haze, height
  o.onBeforeRender = (r, s, cam) => { const t = r.getRenderTarget(); if (t) size.set(t.width, t.height); else r.getDrawingBufferSize(size); const h = size.y; uView.value.set(Math.max(1, h / 1080), h * .5 * cam.projectionMatrix.elements[5], Math.min(1, ctx.env.fog), h); uAsp.value = size.x / h; m.uniformsNeedUpdate = true; };
  return { always: o };
}
