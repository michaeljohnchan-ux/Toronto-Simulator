/* WEATHER: what falls and flashes. The state machine (env.rain, snowfall, wet, snow, wind ...) lives in src/modules/sky/states.js.
   GPU rain streaks, splashes and snowflakes in boxes that wrap around the camera; a 64 m CPU height probe (terrain, solids, floors) keeps them out from under roofs and decks.
   Events: 'lightning' {x,y,z,distance,strength} at the flash, 'thunder' {x,y,z,distance,strength} when the sound arrives (distance / 343 s). */
import * as THREE from 'three';
import { rng, pointInPoly, smoothstep, clamp } from '../../core/util.js';
import { edgeDist } from '../../core/edge.js';
export const order = 92;   // after the player has moved the camera
const N = 64;
const HEAD = /* glsl */`
uniform vec3 uCam,uOff,uBox,uVel,uTint; uniform float uTime,uPx,uAmt,uNight; uniform vec4 uGust; // wind direction, strength of the gusts 0..1, distance the sheets have travelled
 uniform sampler2D uProbe; uniform vec4 uProbeRect; in vec4 seed; out vec2 vQ; out float vA; out vec3 vC;
float top(vec2 p){ vec2 q=(p-uProbeRect.xy)*uProbeRect.z; if(q.x<0.||q.y<0.||q.x>1.||q.y>1.) return -1e3; return textureLod(uProbe,q,0.).r; }
void kill(){ gl_Position=vec4(2.,2.,2.,1.); vA=0.; vQ=vec2(0.); vC=vec3(0.); }
`;
const FRAG = (body) => `precision highp float; in vec2 vQ; in float vA; in vec3 vC; layout(location=0) out highp vec4 o; void main(){ float a=vA; ${body} o=vec4(vC,a);\n#define gl_FragColor o\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n#undef gl_FragColor\n}`;
const RAIN = HEAD + /* glsl */`void main(){ vec3 r=mod(seed.xyz*uBox+uOff*(1.+0.*seed.w)-uCam,uBox)-uBox*.5, w=uCam+r; float ty=top(w.xz); if(w.y<ty||length(r)<.7){ kill(); return; }
 vec3 dir=normalize(uVel); float d=length(r),L=(.22+.3*seed.w)*(uBox.x>40.?2.2:1.),px=d*uPx,wd=max(.0022,px*.85); vec3 side=normalize(cross(dir,r)); vQ=position.xy; vec3 p=w+side*position.x*wd+dir*(position.y*.5*L);
 float sheet=.5+.5*sin(dot(w.xz,uGust.xy*.21+uGust.yx*vec2(-.06,.06))-uGust.w); vA=uAmt*(.55+.45*seed.w)*min(1.,.0075/wd+.17)*smoothstep(.8,5.,d)*(1.-smoothstep(uBox.x*.36,uBox.x*.5,length(r.xz)))*mix(1.,.45+1.1*sheet,uGust.z); vC=uTint*(1.12-.5*smoothstep(-.02,.45,r.y/d))+uNight*vec3(.58,.49,.40)*exp(-max(w.y-max(ty,0.),0.)*.09); gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`;
const SNOW = HEAD + /* glsl */`void main(){ vec3 s=seed.xyz*uBox+uOff*(.75+.25*floor(seed.w*3.)); vec3 wob=vec3(sin(uTime*(.7+seed.x)+seed.w*40.),.25*sin(uTime*1.3+seed.y*30.),cos(uTime*(.6+seed.z)+seed.x*40.))*.35; wob.xz+=uGust.z*vec2(sin(s.y*.55+uTime*1.1),cos(s.y*.47+s.x*.3+uTime*.9))*.8; vec3 r=mod(s+wob-uCam,uBox)-uBox*.5,w=uCam+r; float ty=top(w.xz); if(w.y<ty||length(r)<.5){ kill(); return; }
 float d=length(r),px=d*uPx,rad=(.007+.021*seed.w*seed.w*seed.w)*(uBox.x>40.?1.9:1.),wd=max(rad,px*2.1); vQ=position.xy; vec3 X=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]),Y=vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1]); vec3 p=w+(X*position.x+Y*position.y)*wd;
 vA=uAmt*min(1.,rad*rad/(wd*wd)*1.15+.8)*smoothstep(.6,2.2,d)*(1.-smoothstep(uBox.x*.34,uBox.x*.5,length(r.xz))); vC=uTint*(1.5-1.04*smoothstep(-.02,.35,r.y/d))+uNight*vec3(.42,.36,.29)*exp(-max(w.y-max(ty,0.),0.)*.11); // lit by the street lamps at night; white against the city, grey against the sky it falls from
 gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`;
const SPLASH = HEAD + /* glsl */`float h1(float n){ return fract(sin(n)*43758.5453); } void main(){ float t=uTime*(2.6+seed.w)+seed.w*17.,k=floor(t),f=t-k; vec2 c=vec2(h1(seed.x*91.7+k*1.31),h1(seed.y*57.3+k*2.17)); c=mod(c*uBox.x-uCam.xz,uBox.x)-uBox.x*.5; vec2 g=uCam.xz+c; float y=top(g); if(y<-900.||y>uCam.y+3.){ kill(); return; }
 float d=length(vec3(c.x,y-uCam.y,c.y)),s=max(mix(.018,.075,f)*(.6+.8*seed.z),d*uPx*1.3); vec3 X=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]); vQ=position.xy; vec3 p=vec3(g.x,y+.012,g.y)+X*position.x*s+vec3(0.,(position.y*.5+.5)*s*1.1,0.);
 vA=uAmt*(1.-f)*(1.-f)*.6*(1.-smoothstep(uBox.x*.3,uBox.x*.5,length(c))); vC=uTint*1.25+uNight*vec3(.5,.43,.35); gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`;

// high / ultra only: drops from the edges of awnings and canopies (seed = edge point, phase), and snow snaking over the ground in the wind
const DRIP = HEAD + /* glsl */`uniform float uDry; void main(){ float T=mix(.9,2.6,fract(seed.w*7.3))*(1.+uDry*3.),q=uTime/T+seed.w*31.,k=fract(q)*T; vec3 w=seed.xyz; float y0=w.y,g=max(k-.35,0.); w.y=y0-4.9*g*g; float base=top(w.xz); if(seed.y<-900.||w.y<max(base>y0-1.?-1e3:base,y0-7.)){ kill(); return; }
 vec3 r=w-uCam; float d=length(r),px=d*uPx,L=max(.012,g*.10),wd=max(.0035,px*.8); vec3 side=normalize(cross(vec3(0.,1.,0.),r)); vQ=position.xy; vec3 p=w+side*position.x*wd+vec3(0.,position.y*.5*L,0.); vA=uAmt*min(1.,.006/wd+.12)*smoothstep(.5,1.5,d)*(1.-smoothstep(16.,26.,d)); vC=uTint*1.2; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`;
const SPIN = HEAD + /* glsl */`void main(){ vec2 wd=uGust.xy,sd=vec2(-wd.y,wd.x); vec3 r=mod(seed.xyz*uBox+uOff*(.8+.4*seed.w)-uCam,uBox)-uBox*.5; vec2 c=r.xz; c+=sd*sin(dot(c+uCam.xz,wd)*.35+uTime*.7)*1.2; vec2 g=uCam.xz+c; float y=top(g); if(y<-900.||y>uCam.y+2.){ kill(); return; }
 float d=length(vec3(c.x,y-uCam.y,c.y)),n=.5+.5*sin(dot(g,sd)*.55+2.*sin(dot(g,wd)*.12-uTime*.6)); vQ=position.xy; vec2 q=g+wd*position.x*(.9+1.6*seed.w)+sd*position.y*(.10+.16*seed.z); vec3 p=vec3(q.x,y+.05+.05*seed.z,q.y);
 vA=uAmt*.34*n*n*smoothstep(1.,3.,d)*(1.-smoothstep(uBox.x*.28,uBox.x*.5,length(c))); vC=uTint*1.1; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`;

export default async function create(ctx) {
  const { scene, camera, env } = ctx, eu = env.uniforms, rnd = rng(9417);
  const probe = new Float32Array(N * N).fill(-1000), pTex = new THREE.DataTexture(probe, N, N, THREE.RedFormat, THREE.FloatType); pTex.needsUpdate = true; const pRect = new THREE.Vector4(0, 0, 1 / N, 0); let px = 1e9, pz = 1e9, pAge = 99;
  function buildProbe() {
    const x0 = Math.round(camera.position.x / 4) * 4 - N / 2, z0 = Math.round(camera.position.z / 4) * 4 - N / 2, set = new Set(), col = ctx.collision; px = camera.position.x; pz = camera.position.z; pAge = 0;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) probe[j * N + i] = Math.max(0, ctx.heightAt(x0 + i + 0.5, z0 + j + 0.5));
    for (const g of [col.grid, col.floors]) for (let x = x0; x <= x0 + N; x += col.cell) for (let z = z0; z <= z0 + N; z += col.cell) for (const s of col.at(g, x, z)) set.add(s);
    for (const s of set) { const b = s.bb, i0 = Math.max(0, Math.floor(b[0] - x0)), i1 = Math.min(N - 1, Math.ceil(b[2] - x0)), j0 = Math.max(0, Math.floor(b[1] - z0)), j1 = Math.min(N - 1, Math.ceil(b[3] - z0));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const x = x0 + i + 0.5, z = z0 + j + 0.5; if (!pointInPoly(x, z, s.poly)) continue; const y = s.yAt ? s.yAt(x, z) : s.y1 ?? s.y; if (Number.isFinite(y) && y > probe[j * N + i]) probe[j * N + i] = y; } }
    pRect.x = x0; pRect.y = z0; pTex.needsUpdate = true;
  }
  const shared = { uCam: { value: new THREE.Vector3() }, uTime: { value: 0 }, uPx: { value: 0.001 }, uNight: eu.uNight, uProbe: { value: pTex }, uProbeRect: { value: pRect }, uTint: { value: new THREE.Vector3() }, uGust: { value: new THREE.Vector4(1, 0, 0, 0) } };
  const layer = (name, vs, body, count, box, vel) => {
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); const s = new Float32Array(count * 4); for (let i = 0; i < s.length; i++) s[i] = rnd(); g.setAttribute('seed', new THREE.InstancedBufferAttribute(s, 4)); g.instanceCount = 0;
    const m = new THREE.ShaderMaterial({ name, glslVersion: THREE.GLSL3, vertexShader: vs, fragmentShader: FRAG(body), transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { ...shared, uOff: { value: new THREE.Vector3() }, uBox: { value: new THREE.Vector3(...box) }, uVel: { value: new THREE.Vector3(...vel) }, uAmt: { value: 0 } } });
    const o = new THREE.Mesh(g, m); o.name = name; o.frustumCulled = false; o.renderOrder = 50; o.visible = false; o.castShadow = o.receiveShadow = false; o.userData.noAO = true; scene.add(o); return { o, g, m, u: m.uniforms, count, speed: vel[1] };
  };
  const line = 'a*=smoothstep(1.,.2,abs(vQ.x))*smoothstep(1.,.35,abs(vQ.y));', dot = 'a*=smoothstep(1.,.25,length(vQ));', crown = 'float x=abs(vQ.x),y=vQ.y*.5+.5; a*=smoothstep(.22,.02,abs(y-.12-x*x*.75))*smoothstep(1.,.6,x)+smoothstep(.12,.0,length(vec2(x-.55,y-.72)))+.5*smoothstep(.1,.0,length(vec2(vQ.x-.1,y-.9)));';
  const rain = [layer('rain', RAIN, line, 11000, [26, 20, 26], [0, -8.5, 0]), layer('rainFar', RAIN, line, 11000, [80, 46, 80], [0, -9.5, 0])], splash = layer('splash', SPLASH, crown, 2600, [34, 1, 34], [0, 0, 0]);
  const snow = [layer('snow', SNOW, dot, 6000, [20, 16, 20], [0, -0.9, 0]), layer('snowFar', SNOW, dot, 7000, [76, 44, 76], [0, -1.05, 0])];

  const fine = () => ctx.quality.clouds > 0 && ctx.quality.name !== 'medium', ND = 260; let drip = null, spin = null, dripAge = 99;
  /** find the free edges 2.2 - 7 m above the ground around us: that is where water drips */
  function placeDrips() {
    const a = drip.g.attributes.seed, s = a.array, x0 = pRect.x, z0 = pRect.y; let n = 0; dripAge = 0;
    for (let j = 6; j < N - 6; j++) for (let i = 6; i < N - 6 && n < ND * 4; i++) { const h = probe[j * N + i], x = x0 + i + 0.5, z = z0 + j + 0.5; for (const [u, v] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const l = probe[(j + v) * N + i + u], q = h - l; if (l < -900 || q < 2.2 || q > 7) continue; for (let k = 0; k < 2 && n < ND * 4; k++) { const e = rnd() - 0.5; s[n++] = x + u * 0.52 + v * e; s[n++] = h - 0.05; s[n++] = z + v * 0.52 + u * e; s[n++] = rnd(); } } }
    for (; n < ND * 4; n += 4) s[n + 1] = -1000; a.needsUpdate = true;
  }

  // ---- lightning bolt: one reusable ribbon ----
  const MAXS = 420, bPos = new Float32Array(MAXS * 18), bCol = new Float32Array(MAXS * 18), bGeo = new THREE.BufferGeometry(); bGeo.setAttribute('position', new THREE.BufferAttribute(bPos, 3)); bGeo.setAttribute('color', new THREE.BufferAttribute(bCol, 3)); const bMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 10, 14), vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }); const bolt = new THREE.Mesh(bGeo, bMat); bolt.name = 'lightning'; bolt.frustumCulled = false; bolt.visible = false; bolt.renderOrder = 40; scene.add(bolt);
  ctx.materials.register(bMat, { lights: false, shadows: false, wet: false, snow: false, fog: false });
  let next = 4, boltT = -1; const pending = [];
  function strike(x, z, yTop, yBot) {
    yTop += 450;      // it starts well up in the cloud and fades into it
    const c = camera.position, dist = Math.hypot(x - c.x, z - c.z), R = rng((env.elapsed * 1000) | 0), wd = Math.max(0.5, dist * 0.0014), sx = -(z - c.z) / (dist || 1), sz = (x - c.x) / (dist || 1); let n = 0;
    const seg = (a, b, w) => { if (n >= MAXS) return; const k = n++ * 18, q = [[a, -w], [a, w], [b, w], [a, -w], [b, w], [b, -w]]; q.forEach(([p, e], i) => { bPos[k + i * 3] = p[0] + sx * e; bPos[k + i * 3 + 1] = p[1]; bPos[k + i * 3 + 2] = p[2] + sz * e; bCol.fill((w < wd ? 0.45 : 1) * smoothstep(yTop, yTop - 520, p[1]), k + i * 3, k + i * 3 + 3); }); };
    const path = (a, b, j, d, w) => { if (!d) { seg(a, b, w); return; } const m = [(a[0] + b[0]) / 2 + (R() - 0.5) * j, (a[1] + b[1]) / 2 + (R() - 0.5) * j * 0.35, (a[2] + b[2]) / 2 + (R() - 0.5) * j]; path(a, m, j * 0.54, d - 1, w); path(m, b, j * 0.54, d - 1, w); if (d >= 3 && d < 6 && R() < 0.3) path(m, [m[0] + (R() - 0.5) * j * 2.2, m[1] - (0.3 + R()) * j, m[2] + (R() - 0.5) * j * 2.2], j * 0.5, d - 2, w * 0.4); };
    const h = yTop - yBot; path([x + (R() - 0.5) * h * 0.5, yTop, z + (R() - 0.5) * h * 0.5], [x, yBot, z], h * 0.32, 6, wd); bGeo.setDrawRange(0, n * 6); bGeo.attributes.position.needsUpdate = bGeo.attributes.color.needsUpdate = true; bolt.visible = true; boltT = 0;
    const ev = { x, y: yBot, z, distance: Math.hypot(dist, yBot - c.y), strength: clamp(1.3 - dist / 9000, 0.2, 1) }; ctx.services.get('sky')?.flash(x, z, 0.6 + ev.strength); ctx.events.emit('lightning', ev); pending.push({ t: ev.distance / 343, ev });
  }
  const rate = () => ({ low: 0.65, medium: 0.8, high: 1, ultra: 1.4 })[ctx.quality.name] || 1, wrap = (a, b) => ((a % b) + b) % b;
  return {
    strike,
    update(dt) {
      const p = camera.position, r = env.rain, s = env.snowfall, U = shared; pAge += dt;
      if (r > 0.01 || s > 0.01) {
        if (Math.abs(p.x - px) + Math.abs(p.z - pz) > 6 || pAge > 3) buildProbe();
        U.uCam.value.copy(p); U.uTime.value = env.elapsed % 1000; U.uPx.value = Math.tan(camera.fov * Math.PI / 360) / (ctx.renderer.domElement.height * 0.5) * 1;
        const a = eu.uSkyColor.value, h = eu.uHorizonColor.value, l = eu.uSunColor.value, n = env.night, t = U.uTint.value; t.set(a.r * 0.5 + h.r * 0.75 + l.r * 0.05 + 0.045 * n, a.g * 0.5 + h.g * 0.75 + l.g * 0.05 + 0.037 * n, a.b * 0.5 + h.b * 0.75 + l.b * 0.05 + 0.03 * n);
      }
      const alt = p.y - ctx.heightAt(p.x, p.z), high = 1 - smoothstep(350, 700, alt);
      const ws = Math.hypot(env.wind.x, env.wind.y) || 1; U.uGust.value.set(env.wind.x / ws, env.wind.y / ws, clamp(ws / 13), (U.uGust.value.w + dt * ws * 0.25) % 6.2831853);
      const run = (L, amt, alpha, slant) => { const on = amt * high > 0.01; L.o.visible = on; if (!on) return; const v = L.u.uVel.value, o = L.u.uOff.value, b = L.u.uBox.value; v.set(env.wind.x * slant, L.speed, env.wind.y * slant); o.set(wrap(o.x + v.x * dt, b.x * 4), wrap(o.y + v.y * dt, b.y * 4), wrap(o.z + v.z * dt, b.z * 4)); L.g.instanceCount = Math.floor(L.count * Math.min(1, 0.25 + 0.75 * amt) * rate()); L.u.uAmt.value = alpha * high; };
      for (const L of rain) run(L, r, 0.5 + 0.2 * r, 0.28); run(splash, alt < 60 ? r : 0, 0.8, 0); for (const L of snow) run(L, s, 1, 0.24);
      // extra detail where there is power to spare
      if (fine()) {
        if (env.wet > 0.3 && s < 0.1 && alt < 25 && (r > 0.05 || drip)) { drip ||= layer('drips', DRIP, line, ND, [1, 1, 1], [0, 0, 0]); drip.u.uDry ||= { value: 0 }; if (r <= 0.01) { U.uCam.value.copy(p); U.uTime.value = env.elapsed % 1000; if (Math.abs(p.x - px) + Math.abs(p.z - pz) > 8) buildProbe(); } if (pAge < dripAge || (dripAge += dt) > 9) placeDrips(); drip.o.visible = true; drip.g.instanceCount = ND; drip.u.uDry.value = 1 - clamp(r * 3); drip.u.uAmt.value = 0.85 * smoothstep(0.3, 0.6, env.wet); } else if (drip) drip.o.visible = false;
        const blow = s > 0.05 ? smoothstep(5, 9, Math.hypot(env.wind.x, env.wind.y)) * smoothstep(0.3, 0.8, env.snow) : 0; if (blow > 0 && !spin) spin = layer('spindrift', SPIN, 'a*=smoothstep(1.,.0,abs(vQ.x))*smoothstep(1.,.1,abs(vQ.y));', 420, [44, 1, 44], [0, 0, 0]);
        if (spin) { run(spin, alt < 40 ? blow : 0, blow, 0.8); spin.g.instanceCount = 420; }
      } else { if (drip) drip.o.visible = false; if (spin) spin.o.visible = false; }
      // storm
      if (env.weather === 'storm' && r > 0.6) { next -= dt; if (next <= 0) { next = 4 + rnd() * 11; const top = ctx.services.get('sky')?.cloudBase ?? 700; if (rnd() < 0.14) strike(0, 0, Math.max(top + 200, 900), 553); else { const a = rnd() * 6.283, d = 1500 + rnd() * rnd() * 9000, x = p.x + Math.sin(a) * d, z = p.z + Math.cos(a) * d; strike(x, z, top + 150, Math.max(0, ctx.heightAt(x, z))); } } }
      if (boltT >= 0) { boltT += dt; const f = boltT < 0.07 ? 1 : boltT < 0.11 ? 0.2 : boltT < 0.2 ? 0.8 : boltT < 0.42 ? 0.35 * (1 - (boltT - 0.2) / 0.22) : 0; const a = f * smoothstep(20, 220, edgeDist(p.x, p.z)); /* hidden by the mist at the edge of the map */ bMat.color.setRGB(12 * a, 13 * a, 18 * a); if (f <= 0) { boltT = -1; bolt.visible = false; } }
      for (let i = pending.length - 1; i >= 0; i--) if ((pending[i].t -= dt) <= 0) { ctx.events.emit("thunder", { ...pending[i].ev, delay: 0 }); pending.splice(i, 1); }
    },
  };
}
