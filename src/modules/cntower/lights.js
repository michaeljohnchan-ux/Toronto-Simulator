/* The night lighting: the programme of colours, what the other parts' shaders read of it, and the lamps themselves.
   In a part's material (own onBeforeCompile, before ctx.materials.register): Object.assign(shader.uniforms, kit.led.U); put GLSL_LED after '#include <common>'; add to totalEmissiveRadiance after '#include <emissivemap_fragment>'.
   Heights and angles are the tower's own metres: y above the lake, a = atan(z, x). All functions are cheap (no loops, one hash at most).
     vec3 cnLed(float y, float a)    colour of the show at that place, linear, about 0..1, NOT times uNight. LED tubes in the lift shafts: cnLed * uNight * 2..3 on the tubes, .4 on the rails
     vec3 cnPod(float y, float a)    the pod's own colour, the same scale. Lit radome: cnPod * uNight * 1.5..2.5 with a slight ripple round it (about 72 lamps)
     vec3 cnWash(vec3 pos, vec3 n)   light that falls on a painted or concrete surface at night, uNight INCLUDED: totalEmissiveRadiance += diffuseColor.rgb * cnWash(pos, n). pos = tower metres, n = outward normal in the same axes (not view space).
                                     Below the pod: warm grey city light, one side brighter. Pod roof to tip: the coloured floods that stand on the roof, on the SkyPod and on each step of the mast
     vec3 cnFlood(vec3 pos, vec3 n, float y0, float h)   one ring of coloured floods at height y0 shining up the wall, gone after about h metres. Same use as cnWash; for a ledge cnWash does not know
   For a look at one programme: ?cnled=red|canada|blue|orange|white|show */
import * as THREE from 'three';
const col = (h) => new THREE.Color(h), P = (a, b, pod, wave = .1, speed = .02, spark = 0, sharp = 0, gain = 1) => ({ a: col(a), b: col(b), pod: col(pod), v: [wave, speed, spark, sharp, gain] });
// a, b = foot and top of the lift shafts (b also washes everything above the pod), pod
const CALM = { red: P(0xff2a10, 0xff0a1e, 0xff3020), canada: P(0xff1208, 0xffe6dc, 0xff2418, .3), blue: P(0x1420ff, 0x2038ff, 0x1078ff), orange: P(0xff2c10, 0xff4a18, 0xff7a1c), white: P(0xffd9bc, 0xfff0e2, 0xffe2c8) };
const ORDER = ['red', 'red', 'red', 'canada', 'red', 'red', 'blue', 'red', 'red', 'orange', 'red', 'canada', 'white'], HOLD = 150, SHOW_S = 60;
const SHOW = [P(0xff0a08, 0x300004, 0xffe6dc, 1, .35, .3, .6, 1.25), P(0xffe6dc, 0x1828ff, 0xff1a10, 1, .3, .6, .7, 1.15), P(0xff1a10, 0xffb080, 0xff5030, 1, .22, .8, .2, 1.2), P(0xff0a08, 0xffe6dc, 0xff1a10, 1, .5, .4, 1, 1.25)];
export const GLSL_LED = /* glsl */`
uniform vec3 uLA,uLB,uLC; uniform vec4 uLW,uLX; uniform float uNight,uTime;
float cnHash(vec2 p){p=fract(p*vec2(.1031,.1030));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x);}
vec3 cnLed(float y,float a){float g=smoothstep(40.,300.,y),w=.5+.5*sin(6.2831853*(y*.0052-uLW.y));w=mix(w,smoothstep(.4,.6,w),uLW.w);vec3 c=mix(uLA,uLB,mix(g,w,uLW.x));
 float s=uLW.z>.01?step(.97,cnHash(floor(vec2(y*.33,a*8.))+floor(uTime*8.)))*uLW.z:0.;return mix(c,vec3(1.5),s)*uLX.x;}
vec3 cnPod(float y,float a){return uLC*uLX.x;}
vec3 cnFlood(vec3 p,vec3 n,float y0,float h){float d=p.y-y0,a=atan(p.z,p.x);float up=exp(-max(d,0.)/h)*step(0.,d)*(.55+.45*smoothstep(0.,3.,d)),rip=1.+.22*cos(a*6.+1.)*exp(-max(d,0.)/14.);return cnLed(max(p.y,366.),a)*uNight*up*rip*(.55+.45*clamp(1.-n.y,0.,1.));}
vec3 cnWash(vec3 p,vec3 n){
 if(p.y<364.){float s=.5+.5*dot(n.xz,vec2(.55,.835)),u=.5-.5*n.y;return vec3(1.,.86,.70)*uNight*(.1+.2*s*s+.05*u)*mix(1.25,.85,smoothstep(10.,330.,p.y));}
 return vec3(.05,.045,.04)*uNight+1.7*(cnFlood(p,n,364.,110.)*step(p.y,449.)+cnFlood(p,n,449.,26.)*step(p.y,500.)+cnFlood(p,n,500.,16.)*step(p.y,524.)+cnFlood(p,n,524.,12.));}
`;
export function led(ctx) {
  const env = ctx.env, c0 = CALM.red, v = c0.v.slice(), want = new URLSearchParams(globalThis.location?.search || '').get('cnled');
  const U = { uLA: { value: c0.a.clone() }, uLB: { value: c0.b.clone() }, uLC: { value: c0.pod.clone() }, uLW: { value: new THREE.Vector4(v[0], 0, 0, 0) }, uLX: { value: new THREE.Vector4(1, 0, 0, 0) }, uNight: env.uniforms.uNight, uTime: env.uniforms.uTime };
  let t = 0, phase = 0, show = 0, hour = Math.floor(env.time), first = true;
  return {
    U, get show() { return show > 0; },
    update(dt) {
      const h = Math.floor(env.time); if (h !== hour) { const d = Math.abs(env.time - hour - 1); hour = h; if (d < .1 || d > 22.9) show = SHOW_S; }       // the clock ran past a full hour (not: was set to another time)
      t += dt; show = Math.max(0, show - dt); const on = show > 0 || want === 'show', p = on ? SHOW[Math.floor(t / 15) % SHOW.length] : CALM[want] || CALM[ORDER[Math.floor(t / HOLD) % ORDER.length]], k = first ? 1 : 1 - Math.exp(-dt / (on ? .8 : 7)); first = false;
      U.uLA.value.lerp(p.a, k); U.uLB.value.lerp(p.b, k); U.uLC.value.lerp(p.pod, k); for (let i = 0; i < 5; i++) v[i] += (p.v[i] - v[i]) * k;
      phase = (phase + dt * v[1]) % 1000; U.uLW.value.set(v[0], phase, v[2], v[3]); U.uLX.value.x = v[4];
    },
  };
}
export const Y = 340;
export function build() { return null; }
