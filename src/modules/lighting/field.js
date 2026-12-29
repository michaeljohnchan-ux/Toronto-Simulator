/* City field: two camera-centred levels (about 1.5 km at 4 m, 6 km at 16 m) derived on the GPU from the lidar building heights in public/data/lighting:
   per-quadrant sky visibility at street level, mean height of what blocks the sky, the height above which the sun reaches (building shadows far beyond the cascades), canopy / road decks, lamp glow. */
import * as THREE from 'three';
import { U, set, uTs, tier, pass, draw, makeRT } from './shared.js';
import { TILE, isCore, inRange, clamp } from '../../core/util.js';
const HMAX = 560, GN = 65;
const COMMON = /* glsl */`
uniform sampler2D uH0,uH1,uG0,uG1; uniform vec4 uR0,uR1,uR; uniform float uN;   // R: x0,z0,1/size,texel
bool in0(vec2 p){ vec2 a=(p-uR0.xy)*uR0.z; return min(a.x,a.y)>.002&&max(a.x,a.y)<.998; }
vec4 raw(vec2 p){ return in0(p)?texture(uH0,(p-uR0.xy)*uR0.z):texture(uH1,(p-uR1.xy)*uR1.z); }
float hgt(vec2 p){ float v=raw(p).r; return v*v*${HMAX}.; }
float gnd(vec2 p){ return in0(p)?texture(uG0,((p-uR0.xy)*uR0.z*${GN - 1}.+.5)/${GN}.).r:texture(uG1,(clamp((p-uR1.xy)*uR1.z,0.,1.)*${GN - 1}.+.5)/${GN}.).r; }
vec2 here(){ return uR.xy+fract(gl_FragCoord.xy/uN)/uR.z; }
// inside a building: use the nearest open spot, so facades and pavements read street values
vec2 street(vec2 p){ if(hgt(p)<2.) return p; for(int s=1;s<9;s++) for(int k=0;k<8;k++){ float a=float(k)*.785398; vec2 q=p+vec2(cos(a),sin(a))*float(s)*uR.w; if(hgt(q)<2.) return q; } return p; }
`;
const F_VIS = COMMON + /* glsl */`
void main(){ vec2 p=street(here()); float own=hgt(p); own=own<2.?0.:own; vec4 V=vec4(0.);
  for(int q=0;q<4;q++){ float b=q==0?0.:q==1?3.14159265:q==2?1.5707963:-1.5707963,s=0.; for(int k=0;k<AZ;k++){ float a=b+((float(k)+.5)/float(AZ)-.5)*1.5707963,t=0.,d=uR.w*1.05; vec2 u=vec2(cos(a),sin(a)); for(int i=0;i<ST;i++){ t=max(t,(hgt(p+u*d)-own)/d); d*=GROW; } s+=1./(1.+t*t); } V[q]=s/float(AZ); }
  o=V; }`;
const F_INFO = COMMON + /* glsl */`uniform vec3 uL;
void main(){ vec2 h0=here(),p=street(h0); float g=gnd(h0),H=0.,W=0.;
  for(int k=0;k<8;k++){ float a=float(k)*.785398,t=0.,hh=0.,d=uR.w*1.05; vec2 u=vec2(cos(a),sin(a)); for(int i=0;i<ST;i++){ float h=hgt(p+u*d); if(h/d>t){ t=h/d; hh=h; } d*=GROW; } float w=t*t/(1.+t*t); H+=hh*w; W+=w; }
  H=W>.02?H/W:1.; float S=-1e3; vec2 e=normalize(uL.xz+1e-6); float tn=uL.y/max(length(uL.xz),1e-4),d=uR.w*1.0; if(uL.y>.002) for(int i=0;i<SUN;i++){ vec2 q=h0+e*d; S=max(S,gnd(q)+hgt(q)-d*tn); if(d*tn>560.) break; d+=max(uR.w*.95,d*.035); }
  float c=floor(raw(h0).g*255.+.5),cv=c>127.5?1.+(c-128.)*.5:floor(c/16.)/7.*.99; o=vec4(g,H,S,cv); }`;
const F_LAMP = COMMON + /* glsl */`void main(){ vec2 l=raw(here()).ba; o=vec4(l*l*4.,0.,1.); }`;

export class Field {
  constructor(ctx) {
    this.ctx = ctx; this.r = ctx.renderer; this.core = new Map(); this.city = null; this.ready = false; this.sun = new THREE.Vector3(0, -2, 0); this.build(ctx.quality);
    this.loading = ctx.loadPack('data/lighting/city.bin').then(p => { this.city = p; this.dirty = true; if (!p) console.warn('lighting: city field missing'); });
  }
  build(q) {
    const t = tier(q), N = this.N = t < 1 ? 192 : t < 2 ? 256 : 384; this.rt?.dispose(); this.rt = makeRT(N * 2, N * 3, { name: 'cityField' }); U.uTsField.value = this.rt.texture;
    this.lv = [4 * 384 / N, 16 * 384 / N].map((texel, i) => { const h = new THREE.DataTexture(new Uint8Array(N * N * 4), N, N); h.magFilter = h.minFilter = THREE.NearestFilter; const g = new THREE.DataTexture(new Uint16Array(GN * GN), GN, GN, THREE.RedFormat, THREE.HalfFloatType); g.magFilter = g.minFilter = THREE.LinearFilter; return { i, texel, size: texel * N, h, g, x0: 1e9, z0: 1e9, R: new THREE.Vector4() }; });
    const [a, b] = this.lv; this.u = { uH0: { value: a.h }, uH1: { value: b.h }, uG0: { value: a.g }, uG1: { value: b.g }, uR0: { value: a.R }, uR1: { value: b.R }, uR: { value: null }, uN: { value: N }, uL: { value: this.sun } };
    const D = t < 1 ? { AZ: 2, ST: 7, GROW: '1.75', SUN: 26 } : { AZ: 4, ST: 11, GROW: '1.45', SUN: 60 };
    this.m = [F_VIS, F_INFO, F_LAMP].map((f, i) => pass(['fieldVis', 'fieldInfo', 'fieldLamp'][i], f, this.u, D)); this.dirty = true; this.jobs = [];
  }
  tile(tx, tz) { if (!inRange(tx, tz)) return; const k = tx + '_' + tz; if (!this.core.has(k)) { this.core.set(k, null); this.ctx.loadPack(`data/lighting/core_${k}.bin`).then(p => { this.core.set(k, p); this.dirty = true; }).catch(() => { }); } return this.core.get(k); }
  fill(L, cx, cz) {
    const { N } = this, C = this.city, s = L.texel, snap = s * 32, x0 = Math.round((cx - L.size / 2) / snap) * snap, z0 = Math.round((cz - L.size / 2) / snap) * snap; if (x0 === L.x0 && z0 === L.z0 && !this.dirty) return false;
    L.x0 = x0; L.z0 = z0; L.R.set(x0, z0, 1 / L.size, s); const d = L.h.image.data, W = C.meta.w, H = C.meta.h, X = C.meta.x0, Z = C.meta.z0; let T = null, ox = 1e9, oz = 1e9;
    for (let j = 0; j < N; j++) { const z = z0 + (j + 0.5) * s, cj = Math.floor((z - Z) / 16); let tx = 1e9;
      for (let i = 0; i < N; i++) { const x = x0 + (i + 0.5) * s, k = (j * N + i) * 4; 
        if (!L.i) { const ax = Math.floor(x / TILE); if (ax !== tx) { tx = ax; const az = Math.floor(z / TILE); T = isCore(ax, az) ? this.tile(ax, az) : null; ox = ax * TILE; oz = az * TILE; }
          if (T) { const a = Math.floor((z - oz) / 4) * 256 + Math.floor((x - ox) / 4), b = Math.floor((z - oz) / 8) * 128 + Math.floor((x - ox) / 8); d[k] = T.h[a]; d[k + 1] = T.d[b] ? 128 + Math.min(127, (T.d[b] / 255) ** 2 * 1120) : T.c[b]; d[k + 2] = T.lw[b]; d[k + 3] = T.ln[b]; continue; } }
        const ci = Math.floor((x - X) / 16); if (ci < 0 || cj < 0 || ci >= W || cj >= H) { d[k] = d[k + 1] = d[k + 2] = d[k + 3] = 0; continue; } const a = cj * W + ci; d[k] = C.h[a]; d[k + 1] = C.c[a]; d[k + 2] = C.lw[a]; d[k + 3] = C.ln[a]; } }
    const g = L.g.image.data, gs = L.size / (GN - 1); for (let j = 0; j < GN; j++) for (let i = 0; i < GN; i++) g[j * GN + i] = THREE.DataUtils.toHalfFloat(clamp(this.ctx.heightAt(x0 + i * gs, z0 + j * gs), -50, 1000));
    L.h.needsUpdate = L.g.needsUpdate = true; return true;
  }
  run(L, row) { const N = this.N; this.u.uR.value = L.R; draw(this.r, this.m[row], this.rt, [L.i * N, row * N, N, N]); }
  publish(L) { set(23 + L.i, L.R.x, L.R.y, L.R.z, L.texel); }
  update(pos, dir, snap) {
    if (!this.city) return; const rt = this.r.getRenderTarget(), all = !this.ready || snap || this.dirty, sunMoved = this.sun.dot(dir) < (snap ? 0.999999 : 0.99998); if (sunMoved || all) this.sun.copy(dir);
    let done = 0; const [a, b] = this.lv; // the coarse level feeds the fine one's far marches, so it goes first
    if (all || !this.turn) for (const L of [b, a]) { if (!all && done) break; if (this.fill(L, pos.x, pos.z)) { this.run(L, 0); this.run(L, 1); this.run(L, 2); this.publish(L); done++; } }
    this.turn = ((this.turn || 0) + 1) % 5; this.dirty = false;
    if (sunMoved && !done) { this.run(a, 1); this.run(b, 1); }
    if (!this.ready) { this.ready = true; uTs.value[4 * 4 + 3] = 1; } this.r.setRenderTarget(rt);
  }
}
