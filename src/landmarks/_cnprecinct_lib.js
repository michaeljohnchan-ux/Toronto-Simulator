// Shared helpers for the CN Tower precinct (files starting with _ are ignored by the landmark loader).
import * as THREE from 'three';
export const D2R = Math.PI / 180;
const srgb = (h) => new THREE.Color(h);

/** Loft closed sections with identical point counts: rings [{y, p:[[x,z],...]}] bottom -> top, points in increasing angle (x toward z).
 *  keyOf(i) = material key of segment i (null = skip). uv = (lateral metres from the segment centre + uo(i), y). Flat across, smooth up. */
export function loft(b, rings, keyOf, uo = () => 0) {
  const N = rings[0].p.length;
  for (let i = 0; i < N; i++) {
    const k = keyOf(i); if (!k) continue; const j = (i + 1) % N, g = b._g(k), nf = [];
    for (let r = 0; r + 1 < rings.length; r++) {
      const A = rings[r], B = rings[r + 1], a = A.p[i], c = A.p[j], d = B.p[i], ux = c[0] - a[0], uz = c[1] - a[1], vx = d[0] - a[0], vy = B.y - A.y, vz = d[1] - a[1];
      let nx = -uz * vy, ny = uz * vx - ux * vz, nz = ux * vy; const s = (nx * uz - nz * ux) > 0 ? 1 : -1, l = (Math.hypot(nx, ny, nz) || 1) * s; nf.push([nx / l, ny / l, nz / l]);
    }
    let pa = -1, pb = -1;
    for (let r = 0; r < rings.length; r++) {
      const n0 = nf[Math.max(0, r - 1)], n1 = nf[Math.min(nf.length - 1, r)], sharp = n0[0] * n1[0] + n0[1] * n1[1] + n0[2] * n1[2] < 0.94, R = rings[r], a = R.p[i], c = R.p[j], h = Math.hypot(c[0] - a[0], c[1] - a[1]) / 2, o = uo(i);
      const put = (n) => [b._v(g, a[0], R.y, a[1], n[0], n[1], n[2], o - h, R.y), b._v(g, c[0], R.y, c[1], n[0], n[1], n[2], o + h, R.y)];
      const avg = [n0[0] + n1[0], n0[1] + n1[1], n0[2] + n1[2]]; let q = put(sharp ? n0 : avg);
      if (r) g.i.push(pb, pa, q[0], pb, q[0], q[1]);
      if (sharp && r < rings.length - 1) q = put(n1); [pa, pb] = q;
    }
  }
  return b;
}
/** Surface of revolution with metric uv: profile [[r,y],...] bottom->top outside (reverse it for inward faces), u = angle * rRef, v = y (or profile length when flat).
 *  Edges sharper than ~35 degrees are split. a0,a1 = arc in radians. */
export function rev(b, k, prof, seg = 96, { rRef = 22, a0 = 0, a1 = Math.PI * 2, len = false } = {}) {
  const g = b._g(k), nf = []; for (let i = 0; i + 1 < prof.length; i++) { const dr = prof[i + 1][0] - prof[i][0], dy = prof[i + 1][1] - prof[i][1], l = Math.hypot(dr, dy) || 1; nf.push([dy / l, -dr / l]); }
  const L = [0]; for (let i = 1; i < prof.length; i++) L.push(L[i - 1] + Math.hypot(prof[i][0] - prof[i - 1][0], prof[i][1] - prof[i - 1][1]));
  for (let i = 0; i + 1 < prof.length; i++) {
    const nm = nf[i], np = nf[i - 1], nn = nf[i + 1], s0 = np && np[0] * nm[0] + np[1] * nm[1] > 0.82, s1 = nn && nn[0] * nm[0] + nn[1] * nm[1] > 0.82;
    const nA = s0 ? [np[0] + nm[0], np[1] + nm[1]] : nm, nB = s1 ? [nn[0] + nm[0], nn[1] + nm[1]] : nm, A = prof[i], B = prof[i + 1]; let p = null;
    for (let s = 0; s <= seg; s++) { const t = a0 + (a1 - a0) * s / seg, c = Math.cos(t), q = Math.sin(t), u = t * rRef, va = len ? L[i] : A[1], vb = len ? L[i + 1] : B[1];
      const v = [b._v(g, A[0] * c, A[1], A[0] * q, nA[0] * c, nA[1], nA[0] * q, u, va), b._v(g, B[0] * c, B[1], B[0] * q, nB[0] * c, nB[1], nB[0] * q, u, vb)];
      if (p) g.i.push(v[0], p[0], p[1], v[0], p[1], v[1]); p = v; }
  }
  return b;
}
export const circle = (r, n = 48, cx = 0, cz = 0, a0 = 0) => Array.from({ length: n }, (_, i) => [cx + Math.cos(a0 + i / n * Math.PI * 2) * r, cz + Math.sin(a0 + i / n * Math.PI * 2) * r]);

// ---------------------------------------------------------------- programmable LED show
/** colours (sRGB hex), freq cycles per metre, speed cycles/s, sharp 0..1, rain(bow) 0..1, spark(le) 0..1, pod colour. */
const P = (c0, c1, c2, freq, speed, sharp = 0, rain = 0, spark = 0, gain = 1) => ({ c0: srgb(c0), c1: srgb(c1), c2: srgb(c2), v: [freq, speed, sharp, rain, spark, gain] });
const RED = 0xff0a08, WHITE = 0xfff0e6;
const CALM = [P(RED, 0xff2a18, WHITE, 0.0031, 0.03), P(RED, WHITE, RED, 0.0021, 0.022), P(WHITE, RED, RED, 0.0045, 0.035, 0.5), P(0xd00020, 0x7a10ff, 0xff2050, 0.0026, 0.025), P(RED, 0xff5a10, WHITE, 0.0031, 0.028)];
const SEASON = { 11: [P(0xff0a08, 0x08c830, WHITE, 0.0042, 0.03, 0.6), P(0x08c830, WHITE, 0xff0a08, 0.0026, 0.025)], 6: [P(RED, WHITE, WHITE, 0.0062, 0.045, 0.85)], 5: [P(0x2040ff, 0x10c0c0, 0xa030ff, 0.0026, 0.025, 0, 0.5)], 9: [P(0xff4a00, 0x7a10ff, 0xff4a00, 0.003, 0.03)] };
const SHOW = [P(RED, 0x100000, WHITE, 0.0105, 0.5, 0.7, 0, 0.5, 1.4), P(WHITE, 0x2020ff, RED, 0.007, 0.6, 0.8, 0, 0.9, 1.4), P(RED, WHITE, WHITE, 0.0035, 0.35, 0, 1, 0.3, 1.4), P(0x00d0ff, 0xff00c0, WHITE, 0.012, 0.8, 0.4, 0.4, 0.6, 1.4), P(RED, WHITE, RED, 0.02, 1.1, 1, 0, 1, 1.5)];
export class LedShow {
  constructor(env) {
    const c = CALM[0]; this.env = env; this.t = 0; this.phase = 0.2; this.special = 0; this.hour = Math.floor(env.time); this.real = new Date().getHours(); this.v = c.v.slice();
    this.U = { uL0: { value: c.c0.clone() }, uL1: { value: c.c1.clone() }, uL2: { value: c.c2.clone() }, uLp: { value: new THREE.Vector4(c.v[0], 0.2, 0, 0) }, uLq: { value: new THREE.Vector4(0, 1, 0, 0) }, uNight: env.uniforms.uNight, uTime: env.uniforms.uTime };
  }
  update(dt) {
    const e = this.env, h = Math.floor(e.time); if (h !== this.hour) { const d = Math.abs(e.time - this.hour - 1); this.hour = h; if (d < 0.1 || d > 22.9) this.special = 75; }
    if ((this.t += dt) % 5 < dt) { const r = new Date().getHours(); if (r !== this.real) { this.real = r; this.special = 75; } }
    this.special = Math.max(0, this.special - dt); const list = SEASON[e.date.getMonth()] ? SEASON[e.date.getMonth()].concat(CALM.slice(0, 3)) : CALM;
    const p = this.special > 0 ? SHOW[Math.floor((75 - this.special) / 15) % SHOW.length] : list[Math.floor(this.t / 45) % list.length], k = 1 - Math.exp(-dt / (this.special > 0 ? 0.7 : 4)), U = this.U;
    U.uL0.value.lerp(p.c0, k); U.uL1.value.lerp(p.c1, k); U.uL2.value.lerp(p.c2, k); for (let i = 0; i < 6; i++) this.v[i] += (p.v[i] - this.v[i]) * k;
    this.phase = (this.phase + dt * this.v[1]) % 1000; U.uLp.value.set(this.v[0], this.phase, this.v[2], this.v[3]); U.uLq.value.set(this.v[4], this.v[5], 0, 0);
  }
}
export const GLSL_LED = `
uniform vec3 uL0,uL1,uL2; uniform vec4 uLp,uLq; uniform float uNight,uTime;
float cnH(vec2 p){p=fract(p*vec2(.1031,.1030));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x);}
float cnN(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(cnH(i),cnH(i+vec2(1,0)),f.x),mix(cnH(i+vec2(0,1)),cnH(i+vec2(1,1)),f.x),f.y);}
vec3 cnLed(float y,float a){float t=y*uLp.x-uLp.y,w=.5+.5*sin(6.2831853*t);w=mix(w,smoothstep(.42,.58,w),uLp.z);vec3 c=mix(uL0,uL1,w);
 vec3 hu=clamp(abs(fract(t*.6+a*.159+vec3(0.,.6667,.3333))*6.-3.)-1.,0.,1.);c=mix(c,hu*hu,uLp.w);
 float s=step(.965,cnH(floor(vec2(y*.33,a*8.))+floor(uTime*9.)));c=mix(c,vec3(1.6),s*uLq.x);return c*uLq.y;}
vec3 cnPod(float y,float a){vec3 c=mix(uL2,cnLed(y,a),.35+.4*uLq.x);return c;}`;
/** Standard material with our uniforms, an object-space varying (vO) and fragment snippets. */
export function patched(ctx, led, base, { key, frag = '', color = '', rough = '', metal = '', emis = '', normal = '', reg } = {}) {
  const m = new THREE.MeshStandardMaterial(base); m.defines = { ...(m.defines || {}), USE_UV: '' };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, led.U);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vO,vON;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvO=position;vON=normal;');
    let f = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vO,vON;${GLSL_LED}\n${frag}`);
    if (color) f = f.replace('#include <map_fragment>', '#include <map_fragment>\n' + color);
    if (rough) f = f.replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n' + rough);
    if (metal) f = f.replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n' + metal);
    if (normal) f = f.replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + normal);
    if (emis) f = f.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + emis);
    s.fragmentShader = f;
  };
  m.customProgramCacheKey = () => 'cn:' + key; return ctx.materials.register(m, reg);
}
