import * as THREE from 'three';
import { rng } from '../../core/util.js';
/** Grass, meadow, woodland floor, flowerbeds and fallen leaves around the camera. One instanced draw on a wrapped grid: a scrolling window texture holds ground height + surface class
 *  (service 'ground'), the vertex shader does placement, so nothing is uploaded except the window rows that change. */
const T = 128, C = 0.36;                          // window: 128 texels of 0.36 m = 46 m
const VERT = /* glsl */`
uniform highp sampler2D uWin; uniform vec3 uCam0; uniform vec2 uCtr; uniform float uTime; uniform vec2 uWind; uniform float uSnow; uniform vec4 uG; uniform vec2 uSea; attribute vec2 iG; attribute vec4 aB; varying vec3 vCol; varying float vTip; vec3 gP,gN;
vec4 h4(vec2 p){ vec4 q=fract(vec4(p.xyxy)*vec4(.1031,.1030,.0973,.1099)); q+=dot(q,q.wzxy+33.33); return fract((q.xxyz+q.yzzw)*q.zywx); }
float win(ivec2 c){ return texelFetch(uWin,c&${T - 1},0).x; }
void grassMain(){
  vec2 cc=floor(uCtr/uG.x),c=iG+uG.y*floor((cc-iG)/uG.y+.5); vec4 h=h4(mod(c,8192.)+.5); vec2 xz=(c+h.xy)*uG.x; vec2 w=xz/${C}; ivec2 t=ivec2(floor(w)); vec4 wt=texelFetch(uWin,t&${T - 1},0); float cls=wt.z==float(t.x)&&wt.w==float(t.y)?floor(wt.y+.5):-1.; /* a cell not refreshed yet still describes a place 46 m away */ float dist=length(xz-uCam0.xz),dc=length(xz-uCtr);
  float kind=cls==13.||cls==14.?1.:cls==21.?2.:cls==28.?3.:0.; float R=uG.z*(kind==1.?1.:1.25); float keep=kind>0.&&dc<R?1.-smoothstep(R*.55,R,dc):0.; vec4 e=h4(mod(floor(xz/2.7),4096.)+7.); if(h.z>=keep||(kind==2.&&h.w<.35)) { gP=vec3(0.,-1e5,0.); gN=vec3(0.,1.,0.); return; }
  vec2 f=fract(w-.5); ivec2 b=ivec2(floor(w-.5)); float y=mix(mix(win(b),win(b+ivec2(1,0)),f.x),mix(win(b+ivec2(0,1)),win(b+ivec2(1,1)),f.x),f.y); if(abs(y-texelFetch(uWin,t&${T - 1},0).x)>.12) y=texelFetch(uWin,t&${T - 1},0).x;
  float len=kind==1.?.052+.035*h.w+.05*step(.93,h.w):kind==2.?.16+.26*h.w*e.x:.18+.22*h.w; len*=1.-uSnow*.85; float a=h.w*37.+aB.z; vec2 d=vec2(cos(a),sin(a)); float litter=uSea.y*(kind==2.?.9:.30+.5*e.y); bool leaf=h.z*3.71-floor(h.z*3.71)<litter*.55;
  vec3 dry=vec3(.150,.118,.050),lush=kind==1.?mix(vec3(.050,.086,.020),vec3(.072,.100,.028),e.z):vec3(.045,.075,.022); vec3 g=mix(lush,dry,clamp(uSea.x*(.55+.6*e.w)+.10*step(.9,h.w),0.,1.));
  if(leaf&&aB.w>.5){ vec2 q=mat2(d.x,d.y,-d.y,d.x)*(vec2(aB.x*9.,aB.y-.5)*.085); gP=vec3(xz.x+q.x,y+.012+.02*h.z*aB.y,xz.y+q.y); gN=vec3(0.,1.,0.); vCol=mix(vec3(.42,.20,.030),vec3(.33,.065,.018),step(.6,h.w))*(.5+.8*h.z); vCol=mix(vCol,vec3(.16,.09,.04),step(.75,e.w)); vTip=1.; return; }
  float tw=aB.y; vec2 off=d*(uG.x*.42*fract(aB.z*1.7)); float wsp=length(uWind),sw=sin(uTime*2.1+dot(xz,vec2(.55,.37))+h.x*2.)*.5+.5; vec2 lean=d*(.35+.5*fract(aB.z*3.1))*len*tw*tw+uWind*(.010+.016*sw)*len*4.*tw*tw;
  vec2 side=vec2(-d.y,d.x)*aB.x*(kind==1.?.8:1.25)*(1.+dist*.09); gP=vec3(xz.x+off.x+lean.x+side.x,y+len*tw*(1.-.12*fract(aB.z*5.3)),xz.y+off.y+lean.y+side.y); gN=normalize(vec3(d.x*.35,1.,d.y*.35)); vTip=tw; vCol=g*(.62+.62*tw)*(.85+.3*h.x);
  if(kind==3.&&tw>.8&&uSea.x<.5&&uSnow<.2){ vec3 fl=e.x<.3?vec3(.62,.05,.10):e.x<.55?vec3(.70,.42,.03):e.x<.8?vec3(.42,.12,.50):vec3(.75,.72,.68); vCol=mix(vCol,fl,step(.45,fract(h.w*7.+aB.z))); }
}`;
export class Grass {
  constructor(ctx, group) {
    this.ctx = ctx; this.group = group; this.win = new Float32Array(T * T * 4); this.tag = new Int32Array(T * T * 2).fill(1e9); this.tex = new THREE.DataTexture(this.win, T, T, THREE.RGBAFormat, THREE.FloatType); for (let i = 0; i < T * T; i++) this.win[i * 4 + 1] = -1; this.tex.needsUpdate = true; this.next = 0; this.count = 0; this.busy = false;
    const E = ctx.env.uniforms; this.u = { uWin: { value: this.tex }, uCam0: { value: new THREE.Vector3() }, uCtr: { value: new THREE.Vector2() }, uTime: E.uTime, uWind: E.uWind, uSnow: E.uSnow, uG: { value: new THREE.Vector4(.2, 100, 16, 0) }, uSea: { value: new THREE.Vector2() } };
    const m = this.mat = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: .85, metalness: 0 }); m.name = 'veg-grass'; m.userData.samplers = 1; m.envMapIntensity = .5;
    m.onBeforeCompile = (s) => { Object.assign(s.uniforms, this.u); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + VERT).replace('#include <beginnormal_vertex>', 'grassMain(); vec3 objectNormal=gN;').replace('#include <begin_vertex>', 'vec3 transformed=gP-uCam0;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vCol; varying float vTip;').replace('#include <map_fragment>', 'diffuseColor.rgb=vCol;').replace('#include <normal_fragment_begin>', 'vec3 normal=normalize(vNormal); vec3 nonPerturbedNormal=normal;').replace('#include <aomap_fragment>', '#include <aomap_fragment>\nreflectedLight.indirectDiffuse*=mix(.55,1.,vTip); reflectedLight.directDiffuse*=mix(.6,1.,vTip); reflectedLight.directSpecular*=.25;'); };
    m.customProgramCacheKey = () => 'veg-grass3'; ctx.materials.register(m, { snow: .6, wet: .3, translucent: true }); this.setup(ctx.quality);
  }
  isG(c) { return +(c === 13 || c === 14 || c === 21 || c === 28); }
  setup(q) {
    if (this.mesh) { this.group.remove(this.mesh); this.mesh.geometry.dispose(); this.mesh = null; } this.on = q.grass > 0; if (!this.on) return; const N = Math.round(70 + 75 * q.grass), s = .30 - .09 * q.grass, B = 6, r = rng(5), p = [], ix = [], g = new THREE.InstancedBufferGeometry();
    for (let b = 0; b < B; b++) { const k = r() * 60, w = .0042 + .0025 * r(), o = p.length / 4, f = b === 0 ? 1 : 0; if (b < 2) { p.push(-w, 0, k, f, w, 0, k, f, w * .7, .55, k, f, -w * .7, .55, k, f, 0, 1, k, f); ix.push(o, o + 1, o + 2, o, o + 2, o + 3, o + 3, o + 2, o + 4); } else { p.push(-w * 1.2, 0, k, f, w * 1.2, 0, k, f, 0, 1, k, f); ix.push(o, o + 1, o + 2); } }
    g.setAttribute('aB', new THREE.Float32BufferAttribute(p, 4)); g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(p.length / 4 * 3), 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(p.length / 4 * 3), 3)); g.setIndex(ix);
    const R = N * s / 2, G = []; for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) G.push(i, j); g.setAttribute('iG', new THREE.InstancedBufferAttribute(new Float32Array(G), 2)); g.instanceCount = N * N; this.u.uG.value.set(s, N, Math.min(R, 17.5) / 1.25, 0); this.mesh = new THREE.Mesh(g, this.mat); this.mesh.frustumCulled = false; this.mesh.receiveShadow = true; this.group.add(this.mesh);
  }
  season(day) { const s = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }; this.u.uSea.value.set(day < 60 ? .85 : 1 - s(95, 125, day) + .8 * s(300, 340, day) + .18 * s(190, 215, day) * (1 - s(245, 265, day)), s(278, 296, day) * (1 - s(328, 345, day))); }
  update(cam) {
    if (!this.on) return; const G = this.ctx.services.get('ground'), y = cam.y - this.ctx.heightAt(cam.x, cam.z), show = !!G && y < 14; this.mesh.visible = show; this.busy = false; if (!show) return; this.u.uCam0.value.copy(cam); { const e = this.ctx.camera.matrixWorld.elements, l = Math.hypot(e[8], e[10]) || 1, k = this.u.uG.value.z * .3; this.u.uCtr.value.set(cam.x - e[8] / l * k, cam.z - e[10] / l * k); } this.mesh.position.copy(cam); this.mesh.updateMatrixWorld();
    // refresh stale texels, nearest rows first, a slice per frame
    const cx = Math.floor(cam.x / C), cz = Math.floor(cam.z / C), H = T / 2, t0 = performance.now(); let n = 0, ch = false;
    for (let k = 0; k < T * T; k++) { const i = (this.next + k) & (T * T - 1), tx = i & (T - 1), tz = i >> 7, wx = tx + T * Math.floor((cx - tx) / T + .5), wz = tz + T * Math.floor((cz - tz) / T + .5); if (this.tag[i * 2] === wx && this.tag[i * 2 + 1] === wz) continue;
      const was = this.isG(this.win[i * 4 + 1]), X = (wx + .5) * C, Z = (wz + .5) * C, c = G.codeAt(X, Z); this.count += this.isG(c) - was; if (c === -1) { this.win[i * 4 + 1] = -1; ch = this.busy = true; continue; } this.tag[i * 2] = wx; this.tag[i * 2 + 1] = wz; this.win[i * 4] = G.surfaceY(X, Z); this.win[i * 4 + 1] = c; this.win[i * 4 + 2] = wx; this.win[i * 4 + 3] = wz; ch = true; if (!(++n & 63) && performance.now() - t0 > 1.6) { this.next = i + 1; this.busy = true; break; } }
    if (ch) this.stale = true; if (this.stale && (!this.busy || !this.sent) && t0 - (this.sent || 0) > 160) { this.stale = false; this.sent = t0; this.tex.needsUpdate = true; }      // 256 kB per upload: at most six a second (cells not refreshed yet draw nothing)
    this.mesh.visible = this.count > T * T * .03;
  }
}
