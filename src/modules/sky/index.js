/* SKY. Physically based atmosphere (transmittance / multi-scattering / sky-view LUTs), volumetric cloud dome, cirrus, sun, moon, stars,
   city sky-glow, key light, image-based ambient, weather state machine.

   GUARANTEES (updated every frame, order 5, before every other module):
   env.uniforms.uSunColor     colour x intensity of the only DirectionalLight (sun by day, moon by night), already dimmed by overcast
   env.uniforms.uSkyColor     mean radiance of the upper sky incl. clouds (linear, same units as lights)
   env.uniforms.uHorizonColor mean radiance at the horizon: what distant things must fade to (use sky.glsl for the exact, azimuth-dependent colour)
   env.uniforms.uFogDensity   total grey-ish extinction at y = 0, in 1/m: T = exp(-uFogDensity * distance). 3e-5 clear .. 1.5e-3 fog.
   env.{cloud,fog,rain,snowfall,wet,snow,wind}  smoothly driven by env.weather (set the string, or services.sky.setWeather(name, seconds))
   scene.environment          PMREM cube of this sky without sun disc; scene.environmentIntensity is ours too (lightning)

   services.sky = { sunLight, setWeather(name, seconds=25), weatherName, auto (true while 'changeable' weather picks for itself), skyColorAt(dir, out), sunColor, ambientColor, exposure, cloudShadow,
                    uniforms, glsl, glslCloudShadow, flash(x, z, strength), cloudBase }
   sky.glsl (no samplers):  vec3 skyFogColor(vec3 dir); vec3 skyFogTransmittance(vec3 cam, vec3 wpos); vec3 skyApplyFog(vec3 col, vec3 wpos, vec3 cam);
   sky.glslCloudShadow (one sampler): float skyCloudShadow(vec3 wpos)  1 = sun, 0 = shaded. Multiply the directional light with it.
   Both chunks declare their uniforms: Object.assign(shader.uniforms, sky.uniforms).
   Light units: sun ~5 at summer noon with exposure ~1. Night and twilight are compressed here, so lamps/emissives designed for exposure 1 stay valid.
   The sky is one opaque full-screen triangle at depth 1.0, drawn last; linear HDR out, tone mapped only when drawn straight to the canvas. */
import * as THREE from 'three';
import { clamp, lerp, smoothstep } from '../../core/util.js';
import * as G from './glsl.js';
import { edgeUniforms, updateMist } from '../../core/edge.js';
import { Blit, Atmosphere, CloudDome, EnvCapture, transmittance, raw, rt, fullscreenTriangle } from './passes.js';
import { WeatherMachine } from './states.js';
import { dayNumber, siderealAngle, starMatrix, moonAt } from './astro.js';

export const order = 5;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), V4 = () => new THREE.Vector4(), DEG = 180 / Math.PI;
// clear-sky illuminance (log10 lux) against sun altitude: drives the exposure compression between noon and night
const LUX = [[-18, -3.2], [-12, -2.1], [-9, -0.7], [-6, 0.53], [-4, 1.3], [-2, 2.1], [0, 2.75], [2, 3.3], [4, 3.7], [8, 4.05], [15, 4.4], [30, 4.74], [60, 5], [90, 5.05]];
const curve = (T, x) => { let i = 1; while (i < T.length - 1 && x > T[i][0]) i++; const [a, b] = [T[i - 1], T[i]]; return lerp(a[1], b[1], clamp((x - a[0]) / (b[0] - a[0]))); };
const GAINK = [[-18, 0.6], [-9, 0.6], [-5, 0.42], [-2, 0.3], [0, 0.26], [4, 0.36], [10, 0.6], [22, 0.92], [35, 1]];
const KEY = [[-1, 0], [-0.5, 0.12], [0, 0.4], [1, 1.1], [2, 1.75], [4, 2.7], [8, 3.7], [15, 4.8], [30, 5.4], [90, 5.7]];   // key light luminance
const E0 = 5.8, PW = 32, PH = 16, lum = (v) => v.x * 0.2126 + v.y * 0.7152 + v.z * 0.0722;

export default async function create(ctx) {
  const { renderer, scene, camera, env } = ctx, eu = env.uniforms;
  const [noise, maps, moonP, starP] = await Promise.all(['noise', 'maps', 'moon', 'stars'].map(n => ctx.loadPack(`data/sky/${n}.bin`)));
  const tex2 = (d, n, f, mip) => { const t = new THREE.DataTexture(d, n, n, f, THREE.UnsignedByteType); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = mip ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter; t.generateMipmaps = mip; t.unpackAlignment = 1; t.anisotropy = mip ? 4 : 1; t.needsUpdate = true; return t; };
  const tex3 = (d, n, mip) => { const t = new THREE.Data3DTexture(d, n, n, n); t.format = THREE.RedFormat; t.type = THREE.UnsignedByteType; t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.magFilter = t.minFilter = THREE.LinearFilter; if (mip) { t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; } t.unpackAlignment = 1; t.needsUpdate = true; return t; };
  const tex = { shape: tex3(noise.shape, noise.meta.n), detail: tex3(noise.detail, noise.meta.m, true), weather: tex2(maps.weather, maps.meta.n, THREE.RGBAFormat, false), cirrus: tex2(maps.cirrus, maps.meta.m, THREE.RGFormat, true), moon: tex2(moonP.albedo, moonP.meta.n, THREE.RedFormat, true) };

  const wm = new WeatherMachine(ctx), blit = new Blit(renderer), atm = new Atmosphere(blit);
  const live = { uCl: { value: V4() }, uCl2: { value: V4() }, uCl3: { value: V4() }, uMix: { value: V4() }, uWindOff: { value: V(37000, 12000, 0) } };
  let dome = new CloudDome(blit, tex, live, ctx.quality.clouds, ctx.area.simple);

  const pub = { ...edgeUniforms, uFogCol0: { value: V() }, uFogCol1: { value: V() }, uFogCol2: { value: V() }, uFogCol3: { value: V() }, uFogSun: { value: V(1, 0, 0) }, uFogBeta: { value: V() }, uFogA: { value: V4() }, uFogLayer: { value: V4() },
    uCloudShadow: { value: null }, uCloudShadowRect: { value: V4() }, uCloudShadowDir: { value: V4() } };
  const lightDir = V(0, 1, 0), sunDirV = env.sunDir;
  const U = { ...pub, uMie: { value: atm.mie }, uTrans: { value: atm.trans.texture }, uSkyView: { value: atm.view.texture }, uLightDir: { value: lightDir }, uDomeA: { value: null }, uDomeB: { value: null }, uCirrus: { value: tex.cirrus }, uMoonTex: { value: tex.moon },
    uDomeAP: { value: V4() }, uDomeBP: { value: V4() }, uDomeAM: { value: V4() }, uDomeBM: { value: V4() }, uDomeRes: { value: new THREE.Vector2(dome.w, dome.h) }, uDomeMix: { value: 1 }, uCloudSun: { value: V() }, uCloudAmb: { value: V() }, uGround: { value: V() }, uGlow: { value: V() }, uGlowZ: { value: V() }, uDiscSun: { value: V() },
    uMoonCol: { value: V() }, uMoonDir: { value: env.moonDir }, uSunD: { value: sunDirV }, uMoonX: { value: V(1, 0, 0) }, uMoonY: { value: V(0, 1, 0) }, uFlashCol: { value: V(1.5, 1.7, 2.4) }, uBow: { value: V4() }, uVeil: { value: V4() }, uCir: { value: V4() }, uFlash: { value: new THREE.Vector4(0, 0, 1, 0) }, uCirOff: { value: V() }, uNightK: { value: 0 }, uOver: { value: 0 }, uTimeS: { value: 0 }, uDuskK: { value: 0 }, uRelief: { value: 0 }, uCamPos: { value: camera.position } };

  // ---- screen pass: far-plane triangle, after all opaque geometry ----
  const VS = 'out vec3 vDir; uniform mat4 uInvP; uniform mat3 uCamM; void main(){ vec4 p=uInvP*vec4(position.xy,1.,1.); vDir=uCamM*(p.xyz/p.w); \n#ifdef USE_REVERSED_DEPTH_BUFFER\ngl_Position=vec4(position.xy,0.,1.);\n#else\ngl_Position=vec4(position.xy,1.,1.);\n#endif\n }';
  const uPuff = { value: V4() }, uCl2x = { value: 0 }, uInvP = { value: camera.projectionMatrixInverse }, uCamM = { value: new THREE.Matrix3() };
  const skyMat = new THREE.ShaderMaterial({ name: 'sky', glslVersion: THREE.GLSL3, uniforms: { ...U, uInvP, uCamM, uDetail: { value: tex.detail }, uPuff, uCl2x }, defines: { SCREEN: 1, SMOOTH: 1 }, vertexShader: VS, depthWrite: false, depthTest: true, fragmentShader: G.F_SKY.replace('precision highp float;', '') + `
    layout(location=0) out highp vec4 oCol; 
    void main(){ vec3 c=sky(normalize(vDir),1.).rgb; vec2 q=gl_FragCoord.xy${ctx.area.simple ? '' : '+fract(uTimeS)*61.'}; float n=h13(vec3(q,1.))+h13(vec3(q,7.))-1.; c+=n*(.0088*pow(max(c,vec3(0.)),vec3(.55))+.00004); // triangular dither, about one display step in linear light
      oCol=vec4(max(c,vec3(0.)),1.);
      #define gl_FragColor oCol
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      #undef gl_FragColor
    }` });
  const quad = new THREE.Mesh(fullscreenTriangle, skyMat); quad.name = 'sky'; quad.frustumCulled = false; quad.renderOrder = 1000; quad.matrixAutoUpdate = false; quad.castShadow = quad.receiveShadow = false; quad.userData.noAO = true;
  quad.onBeforeRender = (r, s, cam) => { uInvP.value = cam.projectionMatrixInverse; uCamM.value.setFromMatrix4(cam.matrixWorld); };
  scene.add(quad); scene.background = null; scene.fog = null;

  // ---- stars: real catalogue, additive points on the far plane, dimmed by cloud, haze and the horizon ----
  const starG = new THREE.BufferGeometry(); starG.setAttribute('position', new THREE.BufferAttribute(starP.pos, 3, true)); starG.setAttribute('mag', new THREE.BufferAttribute(starP.mag, 1)); starG.setAttribute('tint', new THREE.BufferAttribute(starP.col, 3, true)); starG.boundingSphere = new THREE.Sphere(V(), 1e9);
  const uStarM = { value: new THREE.Matrix3() }, uStar = { value: 0 }, uPx = { value: 1 };
  const starM = new THREE.ShaderMaterial({ name: 'stars', glslVersion: THREE.GLSL3, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { ...U, uStarM, uStar, uPx }, vertexShader: `in float mag; in vec3 tint; out vec3 vC; uniform mat3 uStarM; uniform float uStar,uPx; ${G.F_SKY.replace(/precision highp \w+;/g, '')}
    void main(){ vec3 d=normalize(uStarM*position); vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*d,1.); 
#ifdef USE_REVERSED_DEPTH_BUFFER
gl_Position=vec4(p.xy,p.w*1e-7,p.w);
#else
gl_Position=vec4(p.xy,p.w*.9999999,p.w);
#endif
 float m=mag/25.-2.; gl_PointSize=uPx*clamp(2.9-.22*m,1.9,3.6); vC=vec3(0.);
      if(d.y>0.&&p.w>0.){ float o=sky(d,0.).a; float tw=1.+.35*sin(uTimeS*(5.+mod(float(gl_VertexID),7.))+float(gl_VertexID))*(1.-smoothstep(.1,.9,d.y)); vC=mix(vec3(1.),tint*1.25,.6)*pow(10.,-.4*m)*.62*uStar*tw*(1.-o)*exp(-.28/max(d.y,.04)); } if(vC.g<.0004) gl_Position=vec4(2.,2.,2.,1.); }`,
    fragmentShader: 'in vec3 vC; layout(location=0) out highp vec4 o; void main(){ vec2 q=gl_PointCoord*2.-1.; o=vec4(vC*exp(-dot(q,q)*3.2),1.);\n#define gl_FragColor o\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n#undef gl_FragColor\n}' });
  const stars = new THREE.Points(starG, starM); stars.frustumCulled = false; stars.renderOrder = -1000; stars.name = 'stars'; scene.add(stars);

  // ---- key light ----
  const sun = new THREE.DirectionalLight(0xffffff, 5); sun.name = 'key'; scene.add(sun, sun.target);
  let cap = new EnvCapture(blit, U, ctx.area.simple ? 0 : ctx.quality.clouds || ctx.quality.reflections);      // flat colours reflect no detail
  const REST = ctx.area.simple ? 5 : 1.1;      // seconds between captures while only the clouds drift

  // ---- probe: 32 x 16 panorama of the sky read back without stalling. Rows 0-7 cloudless air, 8-15 the full sky ----
  const pT = rt(PW, PH, { type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }), pBuf = new Float32Array(PW * PH * 4), pNext = new Float32Array(PW * PH * 4), ELEV = [1.2, 6, 14, 24, 36, 50, 65, 82].map(d => d / DEG);
  const pM = raw(G.F_SKY.replace('precision highp float;', 'precision highp float; out vec4 o;') + `uniform float uEl[8]; void main(){ ivec2 i=ivec2(gl_FragCoord.xy); float e=uEl[i.y%8],a=(float(i.x)+.5)/${PW}.*6.2831853; vec3 d=vec3(sin(a)*cos(e),sin(e),-cos(a)*cos(e)); if(i.y<8){ float n=.5-.5*d.z; o=vec4(skyView(d)+(uGlowZ+uGlow*(exp(-d.y*5.5)*.8+.2*exp(-d.y*1.6)))*mix(.5,1.,smoothstep(.1,.9,n)),1.); } else o=vec4(sky(d,0.).rgb,1.); }`, { ...U, uEl: { value: ELEV } }, { PROBE: 1 });
  let probeBusy = false, probeAge = 9;
  const S = { over: 0, skyClear: V(0.1, 0.2, 0.4), skyMean: V(0.1, 0.2, 0.4), irr: V(0.2, 0.3, 0.5), ring: [0, 1, 2, 3].map(() => V()), sunPhys: V(), gain: 1, first: true };
  const W = ELEV.map((e, i) => { const lo = i ? (e + ELEV[i - 1]) / 2 : 0, hi = i < 7 ? (e + ELEV[i + 1]) / 2 : Math.PI / 2; return [Math.sin(hi) - Math.sin(lo), Math.sin(hi) ** 2 - Math.sin(lo) ** 2]; });  // solid-angle and cosine weights, both sum to 1
  function digest() {
    S.skyClear.set(0, 0, 0); S.skyMean.set(0, 0, 0); S.irr.set(0, 0, 0);
    for (let j = 0; j < 8; j++) for (let i = 0; i < PW; i++) { const k = (j * PW + i) * 4, q = ((j + 8) * PW + i) * 4, a = W[j][0] / PW, b = W[j][1] / PW; S.skyClear.x += pBuf[k] * b; S.skyClear.y += pBuf[k + 1] * b; S.skyClear.z += pBuf[k + 2] * b; S.skyMean.x += pBuf[q] * a; S.skyMean.y += pBuf[q + 1] * a; S.skyMean.z += pBuf[q + 2] * a; S.irr.x += pBuf[q] * b; S.irr.y += pBuf[q + 1] * b; S.irr.z += pBuf[q + 2] * b; }
    // least squares of the horizon ring on {1, c, c^4, c^16}, c = half-cosine from the sun azimuth: same basis as skyFogColor()
    const sa = Math.atan2(lightDir.x, -lightDir.z), M = Array.from({ length: 4 }, () => new Float64Array(7));
    for (let i = 0; i < PW; i++) { const c = 0.5 + 0.5 * Math.cos((i + 0.5) / PW * 2 * Math.PI - sa), B = [1, c, c ** 4, c ** 16], l = pBuf[i * 4] + pBuf[i * 4 + 1] + pBuf[i * 4 + 2] + 1e-5, w = 1 / (l * l); for (let r = 0; r < 4; r++) { for (let k = 0; k < 4; k++) M[r][k] += B[r] * B[k] * w; for (let k = 0; k < 3; k++) M[r][4 + k] += B[r] * pBuf[i * 4 + k] * w; } }
    for (let i = 0; i < 4; i++) for (let r = 0; r < 4; r++) if (r !== i) { const f = M[r][i] / M[i][i]; for (let k = i; k < 7; k++) M[r][k] -= f * M[i][k]; }
    for (let r = 0; r < 4; r++) S.ring[r].set(M[r][4] / M[r][r], M[r][5] / M[r][r], M[r][6] / M[r][r]);
  }
  function probeSync() { blit.begin(); blit.draw(pM, pT); renderer.readRenderTargetPixels(pT, 0, 0, PW, PH, pBuf); blit.end(); digest(); }
  function probeAsync() { probeBusy = true; blit.draw(pM, pT); renderer.readRenderTargetPixelsAsync(pT, 0, 0, PW, PH, pNext).then(() => { pBuf.set(pNext); digest(); }).catch(() => { }).finally(() => { probeBusy = false; }); }

  const sunColor = new THREE.Color(), ambientColor = new THREE.Color(), tmp = V(), tmp2 = V(), T = V(), E = V(), moonLocal = V(), up = V(0, 1, 0);
  let shower = 0, flash = 0, flashSeq = [], exposure = 1, moonLum = 0;

  /** all CPU-side state for this instant; cheap */
  function compute(dt) {
    const c = wm.cur, alt = Math.asin(clamp(sunDirV.y, -1, 1)) * DEG, gain = Math.pow(10 ** (curve(LUX, alt) - 5), -0.6) * curve(GAINK, alt), dayF = smoothstep(-15.5, -12.5, alt);
    S.gain = gain; S.over = c.over;
    // moon: real position and phase for the date
    const dn = dayNumber(env.date, env.time); moonAt(dn, moonLocal); env.moonDir.copy(moonLocal); const illum = 0.5 - 0.5 * moonLocal.dot(sunDirV), moonUp = smoothstep(-0.01, 0.12, moonLocal.y); moonLum = Math.pow(illum, 1.6) * moonUp;
    U.uMoonX.value.crossVectors(up, moonLocal).normalize().negate(); U.uMoonY.value.crossVectors(U.uMoonX.value, moonLocal).normalize(); const mf = 1.1 * smoothstep(8, -6, alt) + 0.35 * smoothstep(-4, 10, alt); U.uMoonCol.value.set(1, 0.95, 0.86).multiplyScalar(mf);
    // source of scattered light: sun through twilight, then moon
    const useSun = alt > -14; if (useSun) { lightDir.copy(sunDirV); E.set(1.12, 1.16, 1.3).lerp(tmp.set(0.8, 1.08, 1.27), smoothstep(3, -4, alt)).multiplyScalar(E0 * gain * dayF); } else { lightDir.copy(moonLocal); E.set(0.75, 0.86, 1.05).multiplyScalar(0.075 * moonLum * smoothstep(-14, -16, alt)); }
    const camKm = clamp(camera.position.y, 0, 9000) / 1000, albedo = lerp(0.16, 0.55, env.snow); 
    blit.begin(); const lut = atm.update(c.mie, albedo, clamp(lightDir.y, -0.99, 0.9999), camKm, E); blit.end();
    // key light: sun until it sets, then the moon
    const mieE = c.mie * 1.11; let I;
    if (alt > -1) { transmittance(Math.max(sunDirV.y, 0.002), 0.1, mieE, T); I = curve(KEY, alt); T.multiplyScalar(1 / Math.max(lum(T), 1e-6)); T.lerp(tmp.set(1, 1, 1), alt < 6 ? 0.12 : 0.04); sun.position.copy(sunDirV); }
    else { transmittance(Math.max(moonLocal.y, 0.03), 0.1, mieE, T); T.multiplyScalar(1 / Math.max(lum(T), 1e-6)).multiply(tmp.set(0.78, 0.9, 1.15)); I = 0.055 * moonLum * smoothstep(-3, -8, alt); sun.position.copy(moonLocal); }
    S.keyClear = I; I *= c.key; const mx = Math.max(T.x, T.y, T.z); sun.color.setRGB(T.x / mx, T.y / mx, T.z / mx); sun.intensity = I * mx + flash * 0.35; sun.position.y = Math.max(sun.position.y, 0.012); sun.position.normalize().multiplyScalar(2000).add(camera.position); sun.target.position.copy(camera.position); sun.target.updateMatrixWorld(); sun.updateMatrixWorld();
    sunColor.copy(sun.color).multiplyScalar(sun.intensity); (S.key ||= V()).copy(T).multiplyScalar(S.keyClear);
    // city glow: LED white with leftover sodium, brighter with haze
    const n = smoothstep(2, -9, alt), hz = 1 + c.mie * 12; U.uGlow.value.set(1, 0.79, 0.62).multiplyScalar(0.052 * n * hz); U.uGlowZ.value.set(0.38, 0.5, 0.92).multiplyScalar(0.0185 * n); U.uNightK.value = n;
    // cloud lighting
    const sy = Math.max(lightDir.y, 0), cs = useSun ? Math.min(E0 * gain * dayF, 11 + 6 * smoothstep(0, -4, alt)) : E.y * 1.1; U.uCloudSun.value.set(1, 0.985, 0.97).multiplyScalar(cs * (useSun ? lerp(0.62, 0.85, smoothstep(20, 2, alt)) : 1));
    const deck = tmp2.copy(S.key).multiplyScalar(Math.max(sun.position.y - camera.position.y, 0) / 2000 / Math.PI).add(S.skyClear), dl = lum(deck); deck.lerp(tmp.set(dl * 0.9, dl, dl * 1.12), 0.82).multiplyScalar(c.lum); S.deck = (S.deck || V()).copy(deck).addScaledVector(U.uGlow.value, lerp(0.02, 0.25, smoothstep(-11, -17, alt)) * c.over).addScaledVector(U.uGlowZ.value, 1.5);
    const dusk = smoothstep(4, -4, alt); U.uRelief.value = c.rel; U.uDuskK.value = 0.17 * smoothstep(2.5, -1.2, alt) * smoothstep(-4.6, -1, alt) * dayF * (1 - 0.8 * c.over); U.uCloudAmb.value.copy(S.skyClear).multiplyScalar(lerp(lerp(1.0, 0.5, dusk), 0, c.over)).addScaledVector(deck, lerp(lerp(0.3, 0.03, dusk), 1.9, c.over)); U.uOver.value = c.over;
    // fog / haze, mist at the edge of the map
    updateMist(camera.position, env.elapsed); pub.uMist.value.w = (1 - c.over) * (1 - 0.75 * env.night);
    for (let i = 0; i < 4; i++) { const u = pub['uFogCol' + i].value; u.copy(S.ring[i]).multiplyScalar(1 - c.over); if (!i) u.addScaledVector(S.deck, c.over * (1.06 - 0.15 * c.rel)); }
    if (c.over > 0.3 && c.key > 0.03) { const w = c.key * 5; pub.uFogCol2.value.addScaledVector(S.deck, w * c.over); }
    const kGrey = c.mie * 1.11e-3, k = 0.8; pub.uFogBeta.value.set(5.8e-6 * k + kGrey, 13.6e-6 * k + kGrey, 33.1e-6 * k + kGrey); /* banks of fog roll through, thicker towards the lake */ const bank = clamp((c.layer[0] - 0.003) / 0.012), fog = c.fog * (1 + bank * (0.22 * Math.sin(env.elapsed * 0.043) + 0.13 * Math.sin(env.elapsed * 0.117 + 1) + 0.9 * smoothstep(300, 1000, camera.position.z) * (1 - smoothstep(60, 260, camera.position.y)))); pub.uFogA.value.set(1 / 1250, fog, 1 / c.fogH, 0); pub.uFogLayer.value.set(c.layer[0], c.layer[1] + Math.sin(env.elapsed * 0.05) * 12 * Math.min(1, c.layer[0] * 80), c.layer[2], 0);
    pub.uFogSun.value.set(lightDir.x, 0, lightDir.z).normalize();
    // ground colour used by reflections and beyond the map
    U.uGround.value.set(sunColor.r, sunColor.g, sunColor.b).multiplyScalar(Math.max(sun.position.y - camera.position.y, 0) / 2000 / Math.PI).add(S.irr).multiplyScalar(albedo).multiply(tmp.set(1.02, 1, 0.95)).addScaledVector(U.uGlow.value, 0.9 * (1 - 0.4 * c.over));
    // uniforms every module reads
    eu.uSunColor.value.copy(sunColor); eu.uSkyColor.value.setRGB(S.skyMean.x, S.skyMean.y, S.skyMean.z); tmp.copy(pub.uFogCol0.value).addScaledVector(pub.uFogCol1.value, 0.5).addScaledVector(pub.uFogCol2.value, 0.273).addScaledVector(pub.uFogCol3.value, 0.14); eu.uHorizonColor.value.setRGB(Math.max(0, tmp.x), Math.max(0, tmp.y), Math.max(0, tmp.z));
    eu.uFogDensity.value = pub.uFogBeta.value.y + fog + c.layer[0] * Math.exp(-((c.layer[1] / c.layer[2]) ** 2)); ambientColor.setRGB(S.irr.x, S.irr.y, S.irr.z);
    exposure = lerp(c.exp, 1.12, smoothstep(8, -8, alt));
    // discs, stars
    U.uDiscSun.value.set(1, 0.97, 0.92).multiplyScalar(260 * smoothstep(-1.2, -0.4, alt)); uStar.value = smoothstep(-5, -13, alt) * (1 - 0.5 * moonLum); stars.visible = uStar.value > 0.01 && c.over < 0.97; starMatrix(siderealAngle(dn), uStarM.value); uPx.value = renderer.getPixelRatio() * Math.max(1, renderer.domElement.height / renderer.getPixelRatio() / 1000);
    // cloud field
    live.uCl.value.set(c.base, c.thick, c.cov + 0.035 * Math.sin(env.elapsed * 0.013) * (1 - c.strat) * smoothstep(0, 0.3, c.cov), c.ext); live.uCl2.value.set(c.strat, c.ero, env.elapsed * 0.00035, c.topv); live.uMix.value.fromArray(c.mix); uCl2x.value = c.strat; const cv = smoothstep(0.91, 0.7, c.over); /* nothing to see above a closed deck */ U.uCir.value.set(c.cir[0] * cv, c.cir[1] * cv, c.cir[2] * cv, (1 - c.over) * smoothstep(3, 18, alt)); /* w: an open sky by day, deeper blue on the screen and less of it in the shade */
    const w = c.wind, wl = 1.7; live.uWindOff.value.x += w[0] * wl * dt; live.uWindOff.value.y += w[1] * wl * dt; live.uWindOff.value.z = 1; U.uCirOff.value.x += 24 * dt; U.uCirOff.value.y += 9 * dt; U.uTimeS.value = env.elapsed % 1000;
    uPuff.value.set(live.uWindOff.value.x, live.uWindOff.value.y, ctx.quality.name === 'high' || ctx.quality.name === 'ultra' ? 1 : 1 - smoothstep(0.1, 0.5, c.strat), 2 * Math.tan(camera.fov * Math.PI / 360) / Math.max(200, renderer.domElement.height) * noise.meta.m / 430);
    // showers in the distance, and the bow opposite a low sun while the air is still full of drops
    U.uVeil.value.set(ctx.quality.name === 'low' ? 0 : smoothstep(0.35, 0.8, c.rain) * 0.75, env.wind.x * 0.05, (env.elapsed * 0.004) % 500, c.base);
    shower = Math.max(env.rain, shower - dt / 70); const bow = smoothstep(0.02, 0.2, shower) * smoothstep(0.12, 0.45, c.key) * smoothstep(41, 30, alt) * smoothstep(1.5, 5, alt) * (1 - smoothstep(0.5, 0.9, c.fog * 1000)) * (1 - smoothstep(0.7, 1, c.over)); U.uBow.value.set(sun.color.r, sun.color.g * 0.95, sun.color.b * 1.1, bow).multiplyScalar(1); const bl = lum(S.skyClear) * 0.75; U.uBow.value.x *= bl; U.uBow.value.y *= bl; U.uBow.value.z *= bl;
    return lut;
  }
  function bindDome() {
    const [A, B] = dome.slots, o = live.uWindOff.value, set = (s, t, P, M) => { U[t].value = s.t.texture; U[P].value.copy(s.P); U[M].value.set(o.x - s.off.x, o.y - s.off.y, s.mid, s.valid); };
    set(A, 'uDomeA', 'uDomeAP', 'uDomeAM'); set(B, 'uDomeB', 'uDomeBP', 'uDomeBM'); U.uDomeMix.value = dome.mix; if (dome.solo) U.uDomeAM.value.w = 0; if (dome.solo) { U.uDomeAM.value.z = B.mid; }
    const s = dome.shSlots[0]; pub.uCloudShadow.value = s.t.texture; pub.uCloudShadowRect.value.set(s.x + o.x - s.off.x, s.z + o.y - s.off.y, 1 / dome.span, smoothstep(0.03, 0.1, sun.position.y - camera.position.y > 0 ? (sun.position.y - camera.position.y) / 2000 : 0) * (1 - smoothstep(0.3, 0.9, S.over)) * smoothstep(0.02, 0.06, wm.cur.cov)); pub.uCloudShadowDir.value.set(s.dir.x, s.dir.y, 0, 0);
  }
  /** complete refresh in one go: start-up, instant weather change, teleport */
  function refreshAll() {
    for (let i = 0; i < 3; i++) { compute(0); if (!i) { blit.begin(); dome.flush(camera.position, lightDir); blit.end(); } bindDome(); probeSync(); }
    compute(0); bindDome(); blit.begin(); scene.environment = cap.all(); blit.end(); dirty = false;
  }
  // Without a lighting module (partial test runs) lit materials would get no aerial perspective: patch it in ourselves.
  const fogFallback = () => { if (ctx.services.get('lighting') || ctx.modules.has('lighting')) return; ctx.materials.addPatch({ name: 'skyFog', compile(s, r, mat, o) { if (!o.fog) return; Object.assign(s.uniforms, pub, { uCamPos: eu.uCamPos });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vSkyW;').replace('#include <project_vertex>', '#include <project_vertex>\n{ vec4 swp=vec4(transformed,1.);\n#ifdef USE_INSTANCING\nswp=instanceMatrix*swp;\n#endif\nvSkyW=(modelMatrix*swp).xyz; }');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vSkyW;\n' + (/uniform vec3 uCamPos/.test(s.fragmentShader) ? '' : 'uniform vec3 uCamPos;\n') + G.FOG).replace('#include <tonemapping_fragment>', 'gl_FragColor.rgb=skyApplyFog(gl_FragColor.rgb,vSkyW,uCamPos);\n#include <tonemapping_fragment>'); } }); };
  if (ctx.engine.loaded) fogFallback(); else ctx.events.on('loaded', fogFallback);
  let dirty = true, envT = 0, lastSun = V().copy(sunDirV), lastPos = V().copy(camera.position), lastDeck = 0;
  ctx.events.on?.('quality', (q) => { dome.dispose(); dome = new CloudDome(blit, tex, live, q.clouds, ctx.area.simple); U.uDomeRes.value.set(dome.w, dome.h); refreshAll(); });
  refreshAll();

  const service = {
    sunLight: sun, sunColor, ambientColor, uniforms: pub, glsl: G.FOG, glslCloudShadow: G.CLOUD_SHADOW, cloudShadow: { get texture() { return pub.uCloudShadow.value; }, uniforms: pub },
    get exposure() { return exposure; }, get weatherName() { return wm.name; }, get auto() { return wm.auto; }, get cloudBase() { return wm.cur.base; }, get state() { return wm.cur; },
    setWeather(name, seconds = 25) { wm.set(name, seconds); if (seconds <= 0) dirty = 'all'; },
    /** radiance of the sky (clouds included, no discs) in a world direction; about one frame old */
    skyColorAt(d, out = new THREE.Color()) { const e = Math.asin(clamp(d.y, 0, 1)); let j = 0; while (j < 6 && e > ELEV[j + 1]) j++; const v = clamp((e - ELEV[j]) / (ELEV[j + 1] - ELEV[j])), a = ((Math.atan2(d.x, -d.z) / (2 * Math.PI) + 1) % 1) * PW - 0.5, i0 = Math.floor(a), u = a - i0, at = (i, r, c) => pBuf[((r + 8) * PW + (i + PW) % PW) * 4 + c]; const g = (c) => lerp(lerp(at(i0, j, c), at(i0 + 1, j, c), u), lerp(at(i0, j + 1, c), at(i0 + 1, j + 1, c), u), v); return out.setRGB(g(0), g(1), g(2)); },
    /** lightning: lights the cloud interior around world x,z; decays by itself with a few restrikes */
    flash(x, z, strength = 1) { U.uFlash.value.set(x, z, 2200 + 1800 * Math.random(), 0); let t = 0; flashSeq = []; const n = 2 + Math.floor(Math.random() * 4); for (let i = 0; i < n; i++) { flashSeq.push([t, strength * (i ? 0.35 + 0.65 * Math.random() : 1)]); t += 0.05 + Math.random() * 0.11; } flashSeq.t = 0; },
  };
  ctx.services.provide('sky', service);

  return {
    sky: service, debug: { S, U, atm, get dome() { return dome; }, wm, refreshAll },
    update(dt) {
      wm.update(dt);
      if (flashSeq.length) { flashSeq.t += dt; let f = 0; for (const [t, s] of flashSeq) if (flashSeq.t >= t) f += s * Math.exp(-(flashSeq.t - t) * 16); if (flashSeq.t > 1.2) { flashSeq = []; f = 0; } flash = f; } else flash = 0; U.uFlash.value.w = flash;
      if (dirty === 'all' || lastPos.distanceToSquared(camera.position) > 3000 * 3000) refreshAll();
      lastPos.copy(camera.position); const lut = compute(dt); blit.begin();
      dome.update(dt, camera.position, lightDir); bindDome(); const moved = lastSun.distanceToSquared(sunDirV) > 1e-7 || Math.abs(lum(S.deck) - lastDeck) > lastDeck * 0.01;
      probeAge += dt; if (!probeBusy && probeAge > (moved || lut ? 0.05 : 0.5)) { probeAge = 0; lastDeck = lum(S.deck); probeAsync(); }
      envT += dt; if (cap.idle && envT > (moved ? 0.35 : REST)) { envT = 0; lastSun.copy(sunDirV); cap.start(); } const env2 = cap.step(); if (env2) scene.environment = env2;
      blit.end(); scene.environmentIntensity = 1 - 0.4 * U.uCir.value.w + 1.2 * U.uNightK.value + flash * 2; 
      if (!ctx.services.get('lighting')) renderer.toneMappingExposure = exposure;
    },
  };
}
