import * as THREE from 'three';
/** Top-down buffer around the camera holding wake slopes (rg), foam (b) and churn (a); the water shader reads it as uWake. One instanced draw. */
const MAX = 40;
export class Wakes {
  constructor(ctx, U) {
    this.U = U; this.ctx = ctx; const n = this.n = ctx.quality.name === 'low' ? 512 : 1024; this.rt = new THREE.WebGLRenderTarget(n, n, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true }); this.rt.texture.anisotropy = 8; this.list = [];
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); this.a = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4); this.b = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4); g.setAttribute('aA', this.a); g.setAttribute('aB', this.b); this.g = g; this.R = { value: new THREE.Vector4() };
    const m = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, transparent: true, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, uniforms: { R: this.R, uTime: ctx.env.uniforms.uTime },
      vertexShader: 'attribute vec4 aA,aB; uniform vec4 R; varying vec2 q; varying vec4 vB; void main(){ vec2 d=aA.zw; float L=aB.w; q=vec2(position.x*(L*.40+aB.y),position.y*L); vB=aB; vec2 p=aA.xy-d*(q.y-aB.x*.35)+vec2(-d.y,d.x)*q.x; vec2 c=(p-R.xy)*R.z*2.-1.; gl_Position=vec4(c,0.,1.); vD=d; } '.replace('varying vec4 vB;', 'varying vec4 vB; varying vec2 vD;'),
      fragmentShader: `varying vec2 q; varying vec4 vB,vD_; uniform float uTime; uniform vec4 R;`.replace(',vD_', '') + ` varying vec2 vD; float h(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); } float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
      void main(){ float len=vB.x,beam=vB.y,U=vB.z,L=vB.w,s=q.y,y=abs(q.x),k=9.81/max(U*U,2.); float fade=(1.-smoothstep(.45,1.,s/L))*smoothstep(0.,beam*.4,s); float amp=.30*smoothstep(1.,4.,U)*sqrt(beam/(beam+s*.35)); 
        float arm=beam*.45+s*.33,w=beam*.30+s*.055; float e=(y-arm)/w; float tex=1./R.z/${n}.; float kk=min(k*1.2,1.1); float ph=(s*.58+y*.81)*kk*1.5; float res=smoothstep(1.4,.5,kk*tex*1.5);
        float a=exp(-e*e)*sin(ph)*amp*res; vec2 sl=a*vec2(sign(q.x)*.81,-.58); float tr=step(y,arm)*cos(s*k)*.10*amp*exp(-s/90.)*res; sl.y+=tr; vec2 sw=vec2(-vD.y,vD.x)*sl.x+vD*sl.y;
        float t=s-uTime*0.; float half_=beam*.46+s*.018+1.1*(n(vec2(s*.11,vD.x*9.))-.5); float core=smoothstep(half_,half_*.35,y)*exp(-s/(U*16.+8.)); float bow=exp(-pow((y-beam*.42-s*.27)/(.35+s*.035),2.))*exp(-s/(len*.9+U*2.)); float nn=n(q*vec2(1.6,.55))*.6+n(q*vec2(4.,1.4))*.4;
        float foam=(core*(.35+1.1*nn)+bow*.75*smoothstep(.2,.6,nn))*smoothstep(.8,4.5,U); gl_FragColor=vec4(sw*fade,foam*fade*.95,core*fade); }` });
    this.sc = new THREE.Scene(); const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; this.sc.add(mesh); this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); this.f = new THREE.Vector3(); this.col = new THREE.Color(); this.black = new THREE.Color(0);
  }
  begin() { this.k = 0; }
  /** x,z = stern-ish centre, dx,dz = unit course, speed m/s */
  add(x, z, dx, dz, len, beam, speed) { if (this.k >= MAX || speed < .7) return; const i = this.k++ * 4, A = this.a.array, B = this.b.array; A[i] = x; A[i + 1] = z; A[i + 2] = dx; A[i + 3] = dz; B[i] = len; B[i + 1] = beam; B[i + 2] = speed; B[i + 3] = Math.min(420, 12 + speed * (18 + beam * 5)); }
  render() {
    const c = this.ctx.camera, r = this.ctx.renderer, W = this.U.uWakeR.value; if (!this.k || c.position.y > 3500) { W.w = 0; return; }
    c.getWorldDirection(this.f); const S = Math.min(4000, Math.max(420, Math.abs(c.position.y) * 4.5)), st = S / this.n * 8, h = Math.hypot(this.f.x, this.f.z) || 1; const x = Math.round((c.position.x + this.f.x / h * S * .4 - S / 2) / st) * st, z = Math.round((c.position.z + this.f.z / h * S * .4 - S / 2) / st) * st; this.R.value.set(x, z, 1 / S, 1);
    this.g.instanceCount = this.k; this.a.needsUpdate = this.b.needsUpdate = true; const o = r.getRenderTarget(), al = r.getClearAlpha(), ac = r.autoClear; r.getClearColor(this.col); r.setClearColor(this.black, 0); r.setRenderTarget(this.rt); r.autoClear = true; r.clear(); r.render(this.sc, this.cam); r.setRenderTarget(o); r.setClearColor(this.col, al); r.autoClear = ac;
    this.U.uWake.value = this.rt.texture; W.copy(this.R.value);
  }
}
