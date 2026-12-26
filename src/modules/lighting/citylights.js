/* Every street lamp of the city as a light point: from the air and across the lake the city becomes a sea of lights. Real lamp posts (furniture module) take over nearby. */
import * as THREE from 'three';
import { RANGE, TILE } from '../../core/util.js';
export class CityLights {
  constructor(ctx, lighting) { this.ctx = ctx; this.L = lighting; this.pts = null; this.state = 0; }
  async load() {
    this.state = 1; const p = await this.ctx.loadPack('data/lighting/lamps.bin'); if (!p) return; const n = p.x.length, step = this.ctx.quality.name === 'low' ? 3 : this.ctx.quality.name === 'medium' ? 2 : 1, m = Math.floor(n / step), pos = new Float32Array(m * 3), k = new Uint8Array(m); let i = 0, j = 0;
    for (let t = 0; t < p.count.length; t++) { const x0 = (p.meta.tx0 + t % p.meta.w) * TILE, z0 = (p.meta.tz0 + Math.floor(t / p.meta.w)) * TILE; for (let c = p.count[t]; c > 0; c--, i++) if (i % step === 0 && j < m) { pos[j * 3] = x0 + p.x[i] / 32; pos[j * 3 + 1] = p.y[i] / 10; pos[j * 3 + 2] = z0 + p.z[i] / 32; k[j++] = p.k[i]; } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('kind', new THREE.BufferAttribute(k, 1)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, -9000), 40000);
    const u = this.u = { uFade: { value: 0 }, uPx: { value: 1 }, uGain: { value: 3 * Math.sqrt(step) }, uNear: { value: new THREE.Vector2(450, 800) } };
    const mat = new THREE.ShaderMaterial({ name: 'cityLights', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { ...this.L.uniforms, ...u },
      vertexShader: `attribute float kind; varying vec3 vC; uniform float uFade,uPx,uGain; uniform vec2 uNear; ${this.L.glslFog.replaceAll('cameraPosition,', 'cameraPosition,')}
        void main(){ float c=mod(kind,4.),I=floor(kind/4.)*.1; vec4 mv=viewMatrix*vec4(position,1.); gl_Position=projectionMatrix*mv; float d=length(mv.xyz),h=fract(sin(dot(position.xz,vec2(12.9898,78.233)))*43758.5453);
          vC=(c<.5&&h>.88?vec3(1.,.56,.24):c<1.5?vec3(1.,.80,.56):vec3(.92,.96,1.))*I*uFade*uGain*smoothstep(uNear.x,uNear.y,d)*(.6+.8*h);
          // brightness ~ 1/d^2 once below a pixel; the size is floored so nothing flickers, energy is kept
          float s=uPx*760./d; float z=clamp(s,1.6,5.); vC*=min(9.,34.*s*s/(z*z))*tsFogT(cameraPosition,position); gl_PointSize=z; if(max(vC.r,vC.b)<.002) gl_Position=vec4(2.,2.,2.,1.); }`,
      fragmentShader: 'varying vec3 vC; void main(){ vec2 q=gl_PointCoord*2.-1.; float a=max(0.,1.-dot(q,q)); gl_FragColor=vec4(vC*a*a,1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}' });
    this.pts = new THREE.Points(g, mat); this.pts.name = 'cityLights'; this.pts.renderOrder = 1100; this.pts.matrixAutoUpdate = false; this.ctx.scene.add(this.pts); this.state = 2;
  }
  update() {
    const n = this.ctx.env.night; if (n > 0.2 && !this.state) this.load().catch(e => console.error('city lights', e)); if (!this.pts) return;
    this.pts.visible = n > 0.3; this.u.uFade.value = THREE.MathUtils.smoothstep(n, 0.3, 0.6); this.u.uPx.value = this.ctx.renderer.domElement.height / 1080 * 60 / this.ctx.camera.fov;
  }
}
