// Night: headlight cones through the lighting service for the nearest cars, additive glare sprites for all lamps.
import * as THREE from 'three';
export class NightLights {
  constructor(ctx, root) { this.ctx = ctx; this.root = root; this.near = []; this.h = []; this.n = 0; this.cap = 2400; this.P = new Float32Array(this.cap * 3); this.C = new Float32Array(this.cap * 4); }
  async init() {
    const g = new THREE.BufferGeometry(); this.aP = new THREE.BufferAttribute(this.P, 3).setUsage(THREE.DynamicDrawUsage); this.aC = new THREE.BufferAttribute(this.C, 4).setUsage(THREE.DynamicDrawUsage); g.setAttribute('position', this.aP); g.setAttribute('glare', this.aC);
    this.mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uH: { value: 540 }, uK: { value: 1 } }, vertexShader: `attribute vec4 glare; varying vec3 vC; uniform float uH,uK; void main(){ vec4 m=modelViewMatrix*vec4(position,1.); gl_Position=projectionMatrix*m; float d=max(1.,-m.z),s=glare.a*uH*projectionMatrix[1][1]/d; gl_PointSize=clamp(s,2.,120.); float k=min(1.,s/2.); vC=glare.rgb*uK*k*k*exp(-d*.0007)*smoothstep(1.5,9.,d); }`, fragmentShader: `varying vec3 vC; void main(){ float r=length(gl_PointCoord-.5)*2.; float a=pow(max(0.,1.-r),2.6)+.9*smoothstep(.22,.0,r); gl_FragColor=vec4(vC*a,1.); }` });
    this.pts = new THREE.Points(g, this.mat); this.pts.frustumCulled = false; this.pts.renderOrder = 5; this.pts.visible = false; this.root.add(this.pts); this.max = this.ctx.quality.localLights > 100 ? 14 : this.ctx.quality.localLights > 40 ? 6 : 3;
  }
  begin(p) { this.n = 0; this.p = p; this.near.length = 0; }
  sprite(x, y, z, r, g, b, s) { const i = this.n; if (i >= this.cap) return; this.n++; this.P[i * 3] = x; this.P[i * 3 + 1] = y; this.P[i * 3 + 2] = z; const k = i * 4; this.C[k] = r; this.C[k + 1] = g; this.C[k + 2] = b; this.C[k + 3] = s; }
  car(c, d, m, dark) {
    if (!dark) return; const p = this.p, T = c.dims, s = c.dx, q = c.dz, L = T.length / 2, W = T.width * 0.37, y = c.y + (T.height > 1.9 ? 0.9 : 0.68), fx = (p.x - c.x) / d, fz = (p.z - c.z) / d, f = fx * s + fz * q; if (d < 95) this.near.push([d, c]);
    if (f > 0.05) { const k = 0.6 + 2.4 * Math.pow(f, 4); for (const e of [-1, 1]) this.sprite(c.x + s * (L + 0.04) - q * W * e, y, c.z + q * (L + 0.04) + s * W * e, k, k * 0.93, k * 0.8, 0.3 + 0.35 * f * f); } else if (f < -0.05) { const k = (m & 4 ? 1.5 : 0.35) * (0.4 + 0.6 * -f); for (const e of [-1, 1]) this.sprite(c.x - s * (L + 0.04) - q * W * 1.05 * e, y + 0.12, c.z - q * (L + 0.04) + s * W * 1.05 * e, k, k * 0.03, k * 0.02, 0.24); }
    if (m & 192 && c.seed < 0.3) this.sprite(c.x, c.y + T.height + 0.05, c.z, m & 64 ? 4 : 0.1, 0.1, m & 128 ? 5 : 0.1, 0.9);
  }
  end(ox, oz) {
    const k = this.ctx.env.night; this.pts.visible = this.n > 0; if (this.n) { for (let i = 0; i < this.n; i++) { this.P[i * 3] -= ox; this.P[i * 3 + 2] -= oz; } this.mat.uniforms.uK.value = 0.25 + 0.75 * k; this.mat.uniforms.uH.value = this.ctx.renderer.domElement.height / 2; this.pts.geometry.setDrawRange(0, this.n); for (const [a, s] of [[this.aP, 3], [this.aC, 4]]) { a.clearUpdateRanges(); a.addUpdateRange(0, this.n * s); a.needsUpdate = true; } }
    const S = this.ctx.services.get('lighting'); if (!S?.addLight) return; this.near.sort((a, b) => a[0] - b[0]); const n = k > 0.25 ? Math.min(this.max, this.near.length) : 0; while (this.h.length < n) this.h.push(S.addLight({ x: 0, y: -50, z: 0, color: 0xfff0d8, intensity: 0, range: 42, nightOnly: false, dir: [0, -0.1, -1], cone: 0.5 }));
    for (let i = 0; i < this.h.length; i++) { const h = this.h[i]; if (i >= n) { h.set({ enabled: false }); continue; } const c = this.near[i][1], L = c.dims.length / 2; h.set({ enabled: true, x: c.x + c.dx * (L + 0.1), y: c.y + 0.72, z: c.z + c.dz * (L + 0.1), intensity: 420, dir: [c.dx, -0.075, c.dz] }); }
  }
}
