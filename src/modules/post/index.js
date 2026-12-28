/* POST. scene (HDR half float, reversed float depth; 4 samples per point in the simple area) -> GTAO on the indirect light only -> temporal AA (detailed area) -> bloom, eye adaptation, light shafts -> AgX grade
   -> screen. FXAA where neither kind of antialiasing runs. A picture drawn smaller than the screen (governor.js decides) is enlarged along its edges by the last pass. Nothing here moves while the camera stands still.
   ctx.services.get('post'): set(name, value), get(name), list() -> [{name,label,min,max,step,value,group}], reset(), photo (bool: enables depth of field + motion blur, freezes nothing), focusAt(metres),
   texture (last frame, half size: rgb linear HDR, a = distance along view axis in m), stats. Values persist only if the UI stores them. Query: ?post=0 plain forward render, ?taa=0|1, ?ao=0 */
import * as THREE from 'three';
import * as P from './shaders.js';
import { Governor } from './governor.js';
import { U, set, tier, pass, draw, makeRT, DEBUG } from '../lighting/shared.js';
export const order = 95;
const halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; }, JIT = Array.from({ length: 16 }, (_, i) => [halton(i + 1, 2) - 0.5, halton(i + 1, 3) - 0.5]);
const SET = [
  ['exposure', 'Exposure', -3, 3, 0.05, 0, 'Camera'], ['fov', 'Field of view', 15, 100, 1, 60, 'Camera'], ['adaptation', 'Eye adaptation', 0, 1, 0.05, 0.6, 'Camera'],
  ['contrast', 'Contrast', 0.7, 2, 0.01, 1.55, 'Grade'], ['saturation', 'Saturation', 0, 2, 0.01, 1.3, 'Grade'], ['temperature', 'Warmth', -1, 1, 0.02, 0, 'Grade'], ['tint', 'Tint', -1, 1, 0.02, 0, 'Grade'],
  ['bloom', 'Bloom', 0, 0.3, 0.005, 0.045, 'Lens'], ['shafts', 'Light shafts', 0, 2, 0.05, 0, 'Lens'], ['vignette', 'Vignette', 0, 1, 0.02, 0, 'Lens'], ['grain', 'Film grain', 0, 0.12, 0.002, 0, 'Lens'], ['sharpen', 'Sharpness', 0, 1.5, 0.05, 0.35, 'Lens'], ['ao', 'Ambient occlusion', 0, 2.5, 0.05, 1.35, 'Light'],
  ['dof', 'Depth of field', 0, 1, 1, 0, 'Photo'], ['focus', 'Focus distance (m)', 0.3, 500, 0.1, 12, 'Photo'], ['aperture', 'Aperture f/', 1.2, 16, 0.1, 2.8, 'Photo'], ['motionBlur', 'Motion blur', 0, 1, 0.05, 0, 'Photo'], ['letterbox', 'Letterbox', 0, 1, 1, 0, 'Photo'],
];
export default async function create(ctx) {
  const { renderer, scene, camera, params, env, events } = ctx; if (params.get('post') === '0') return {};
  const val = Object.fromEntries(SET.map(s => [s[0], s[5]])), shot = params.has('shot'), dbg = { value: DEBUG[params.get('debug')] || 0 }, V2 = (x = 0, y = 0) => new THREE.Vector2(x, y), V4 = () => new THREE.Vector4();
  const u = { tDepth: { value: null }, uP: { value: V4() }, uP2: { value: V4() }, uRes: { value: V2() }, tCol: { value: null }, tAO: { value: null }, tHist: { value: null }, tPrev: { value: null }, uCamM: { value: new THREE.Matrix4() }, uPrevVP: { value: new THREE.Matrix4() }, uJ: { value: V4() }, uDC: { value: new THREE.Vector3() }, uK: { value: V4() }, uA: { value: V4() } };
  const R = { frame: 0, hist: 0, snap: 3 }; let rt = null, taa, aoOn, T, key = '', prevPos = new THREE.Vector3(), photo = false, ownFov = null;
  const curVP = new THREE.Matrix4(), rot = new THREE.Matrix4(), pos = new THREE.Vector3(), W = V2(), sunV = new THREE.Vector3();
  let M = {};
  const gl = renderer.getContext(), msMax = Math.max(0, ...(gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA16F, gl.SAMPLES) || [])), wantTaa = () => params.has('taa') ? params.get('taa') !== '0' : ctx.quality.taa;
  const gov = new Governor(ctx), css = V2(), size = () => { renderer.getDrawingBufferSize(W); renderer.getSize(css); const k = gov.scale; if (k > renderer.getPixelRatio() - 1e-3 || photo && ctx.engine.paused) return; /* as many points as the screen has; also a photo being taken */ W.set(Math.max(2, Math.round(css.x * k)), Math.max(2, Math.round(css.y * k))); };
  const samples = (w, h) => taa || w * h > 9e6 || params.get('msaa') === '0' ? 0 : Math.min(ctx.quality.msaa || 0, msMax);      // a big photo would need more than a gigabyte
  /** the passes: made once per quality level */
  function build() { const old = M; M = {}; if (Object.keys(old).length) requestAnimationFrame(() => requestAnimationFrame(() => { for (const k in old) old[k].dispose(); }));      // the new passes take over the compiled programs of the old ones first
    const q = ctx.quality; T = tier(q); taa = wantTaa(); aoOn = q.ao && params.get('ao') !== '0'; key = q.name + taa;
    const g = [V4(), V4(), V4(), V4()].map(value => ({ value })), tex = () => ({ value: null }), shaft = T > 0 ? { SHAFT: 1 } : {};
    M = { ao: pass('gtao', P.AO, u, { SLICES: T > 2 ? 3 : 2, STEPS: T > 2 ? 6 : T > 1 ? 4 : 3 }), aoBlur: pass('aoBlur', P.AO_BLUR, { tAO: tex() }), resolve: pass('resolve', P.RESOLVE, u, taa ? { TAA: 1 } : {}), half: pass('half', P.HALF, u), down: pass('bloomDown', P.DOWN, { tCol: tex(), uFirst: { value: 0 } }), up: pass('bloomUp', P.UP, { tLow: tex(), tCur: tex(), uW: { value: 0.6 } }),
      expose: pass('expose', P.EXPOSE, { tCol: tex(), tOld: tex(), uE: { value: V4() }, uE2: { value: V4() } }), shaft: pass('shafts', P.SHAFTS, { tHalf: tex(), uS: { value: V4() }, uN2: { value: 0 }, uAsp: { value: 1 } }, {}, { blending: THREE.NormalBlending, transparent: true }), dof: pass('dof', P.DOF, { ...u, uF: { value: V4() } }), mb: pass('motionBlur', P.MBLUR, { ...u, uMB: { value: 0 } }),
      comp: pass('composite', P.COMPOSITE, { ...u, tBloom: tex(), tExp: tex(), tShaft: tex(), uG0: g[0], uG1: g[1], uG2: g[2], uG3: g[3], uT: { value: 0 }, uDbg: dbg }, { SHARP: 1, ...shaft }), fxaa: pass('fxaa', P.FXAA, { tCol: tex() }), up2: pass('enlarge', P.ENLARGE, { tCol: tex() }), copy: pass('copy', P.COPY, { tCol: tex() }) };
    ctx.services.get('lighting')?.setSSR(ssrOn());
  }
  const N = { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }, exp = [0, 1].map(() => makeRT(1, 1, N));
  /** the targets: made again for every size. What the eye has adapted to (exp) and the last picture live on, so a change of size does not show. */
  function alloc() {
    const old = rt, w = W.x, h = W.y, w2 = Math.ceil(w / 2), h2 = Math.ceil(h / 2), ms = samples(w, h), big = w * h > 9e6, toScreen = w === renderer.domElement.width && h === renderer.domElement.height;
    const scn = makeRT(w, h, { ...N, depthBuffer: true, samples: ms, name: 'hdr' }); const d = scn.depthTexture = new THREE.DepthTexture(w, h, renderer.state.buffers.depth.getReversed() ? THREE.FloatType : THREE.UnsignedIntType); d.minFilter = d.magFilter = THREE.NearestFilter;
    rt = { w, h, ms, scn, toScreen, res: taa || aoOn ? makeRT(w, h) : null, alt: taa ? makeRT(w, h) : null, tmp: null, half: makeRT(w2, h2), ao: aoOn ? [0, 1].map(() => makeRT(w2, h2, { format: THREE.RGFormat, ...N })) : null, down: [], up: [], ldr: null, shaft: null };
    let a = w2, b = h2; for (let i = 0; i < 6 && Math.min(a, b) > 5; i++) { a = Math.ceil(a / 2); b = Math.ceil(b / 2); rt.down.push(makeRT(a, b)); rt.up.push(makeRT(a, b)); }
    if (old && !big) { const cp = (from, to) => { M.copy.uniforms.tCol.value = from.texture; draw(renderer, M.copy, to); M.copy.uniforms.tCol.value = null; }; if (taa && old.alt && R.hist) cp(old.alt, rt.alt); if (R.hist) cp(old.half, rt.half); } else R.hist = 0; if (taa && !old?.alt) R.hist = 0;
    free(old); u.tDepth.value = d; u.uRes.value.set(w, h); U.uTsPrev.value = rt.half.texture; R.w = w; R.h = h; R.scale = w / renderer.domElement.width; R.samples = ms; R.shaftOn = false;
  }
  const ssrOn = () => params.get('ssr') !== '0' && T >= 2;
  function free(o) { for (const k in o) for (const t of [].concat(o[k])) if (t?.isWebGLRenderTarget) { t.depthTexture?.dispose(); t.dispose(); } }
  function render(dt) {
    size(); const fresh = key !== ctx.quality.name + wantTaa(); if (fresh) build(); if (fresh || !rt || rt.w !== W.x || rt.h !== W.y || rt.ms !== samples(W.x, W.y) || rt.toScreen !== (rt.w === renderer.domElement.width && rt.h === renderer.domElement.height)) alloc();
    gov.begin(); const L = ctx.services.get('lighting'), S = L?.internal; if (S && !R.hooked) { R.hooked = true; L.setSSR(ssrOn()); } if (S) S.jitter = taa; const f = R.frame++; dt = dt || 0.016; if (R.snap > 0) R.snap--;
    if (ownFov !== null && camera.fov !== ownFov) { camera.fov = ownFov; camera.updateProjectionMatrix(); }
    camera.updateMatrixWorld(); const pm = camera.projectionMatrix, e = pm.elements; if (renderer.state.buffers.depth.getReversed() && !camera.reversedDepth) { camera._reversedDepth = true; camera.updateProjectionMatrix(); }
    pos.setFromMatrixPosition(camera.matrixWorld); rot.copy(camera.matrixWorldInverse).setPosition(0, 0, 0); curVP.multiplyMatrices(pm, rot); const e8 = e[8], e9 = e[9], [jx, jy] = taa ? JIT[f % 16] : [0, 0];
    // previous-frame data for reflections and reprojection (camera-relative: no precision loss far from the origin)
    const pv = u.uPrevVP.value, dc = u.uDC.value.copy(pos).sub(prevPos); if (dc.lengthSq() > 900) { R.hist = 0; R.snap = Math.max(R.snap, 1); } for (let i = 0; i < 4; i++) set(30 + i, pv.elements[i * 4], pv.elements[i * 4 + 1], pv.elements[i * 4 + 2], pv.elements[i * 4 + 3]); set(34, rt.half.width, rt.half.height, R.hist > 0 && ssrOn() ? 1 : 0, 0); set(35, dc.x, dc.y, dc.z, 0);
    if (taa) { e[8] -= jx * 2 / rt.w; e[9] -= jy * 2 / rt.h; camera.projectionMatrixInverse.copy(pm).invert(); }
    U.uTs.value[16] = 1; renderer.setRenderTarget(rt.scn); if (!renderer.autoClear) renderer.clear(); renderer.render(scene, camera); U.uTs.value[16] = 0; R.calls = renderer.info.render.calls;
    u.uP.value.set(e[0], e[5], e[8], e[9]); u.uP2.value.set(e[10], e[14], renderer.state.buffers.depth.getReversed() ? 1 : 0, 0); u.uCamM.value.copy(camera.matrixWorld);
    if (taa) { e[8] = e8; e[9] = e9; camera.projectionMatrixInverse.copy(pm).invert(); }
    if (aoOn && val.ao > 0) { u.uA.value.set(2.2, val.ao, taa ? f % 64 : 0, rt.h * 0.5 * e[5]); draw(renderer, M.ao, rt.ao[0]); M.aoBlur.uniforms.tAO.value = rt.ao[0].texture; draw(renderer, M.aoBlur, rt.ao[1]); u.tAO.value = rt.ao[1].texture; u.uK.value.x = 1; } else u.uK.value.x = 0;
    u.tCol.value = rt.scn.texture; u.uJ.value.set(jx, jy, R.hist > 0 ? 1 : 0, 0); u.tPrev.value = rt.half.texture; let out = rt.scn; if (taa || u.uK.value.x) { out = rt.res; if (taa) u.tHist.value = rt.alt.texture; draw(renderer, M.resolve, out); }
    u.tPrev.value = null; u.tHist.value = null; u.tCol.value = out.texture; draw(renderer, M.half, rt.half); R.hist++; pv.copy(curVP); prevPos.copy(pos); let img = out;
    if (photo || val.dof || val.motionBlur) { rt.tmp ||= [makeRT(rt.w, rt.h), makeRT(rt.w, rt.h)]; if (val.dof > 0.5) { const fl = 0.012 / Math.tan(camera.fov * Math.PI / 360), k = fl * fl / (val.aperture * Math.max(val.focus - fl, 0.05)) / 0.024 * rt.h * 0.5; M.dof.uniforms.uF.value.set(val.focus, k, Math.min(rt.h * 0.035, 40), f % 8); u.tCol.value = img.texture; draw(renderer, M.dof, rt.tmp[0]); img = rt.tmp[0]; }
      if (val.motionBlur > 0) { M.mb.uniforms.uMB.value = val.motionBlur; u.tCol.value = img.texture; const t = img === rt.tmp[0] ? rt.tmp[1] : rt.tmp[0]; draw(renderer, M.mb, t); img = t; } }
    // bloom chain
    let src = img === out ? rt.half.texture : img.texture; rt.down.forEach((t, i) => { M.down.uniforms.tCol.value = src; M.down.uniforms.uFirst.value = i ? 0 : 1; draw(renderer, M.down, t); src = t.texture; });
    const n = rt.down.length; let low = rt.down[n - 1].texture; for (let i = n - 2; i >= 0; i--) { M.up.uniforms.tLow.value = low; M.up.uniforms.tCur.value = rt.down[i].texture; draw(renderer, M.up, rt.up[i]); low = rt.up[i].texture; }
    // eye adaptation around the sky module's exposure
    const sky = ctx.services.get('sky'), night = env.night, X = M.expose.uniforms, snap = R.snap > 0 || shot; exp.reverse(); X.tCol.value = rt.down[Math.min(2, n - 1)].texture; X.tOld.value = exp[1].texture;
    X.uE.value.set((sky?.exposure ?? 1) * (1.05 + 0.25 * night), 0.30 * (1 - night) + 0.05 * night, 0.8, 1.7); X.uE2.value.set(snap ? 1 : 1 - Math.exp(-dt / 1.2), snap ? 1 : 1 - Math.exp(-dt / 2.2), val.adaptation, 0); /* slow: turning the head must not make the picture pump */ draw(renderer, M.expose, exp[0]);
    const c = M.comp.uniforms; let sh = 0; if (T > 0 && val.shafts > 0) { sunV.copy(env.sunDir).applyQuaternion(camera.quaternion.clone().invert()); if (sunV.z < -0.05 && env.sunDir.y > -0.03) { const x = sunV.x / -sunV.z * e[0] * 0.5 + 0.5, y = sunV.y / -sunV.z * e[5] * 0.5 + 0.5, m = Math.max(Math.abs(x - 0.5), Math.abs(y - 0.5)); sh = Math.max(0, 1 - Math.max(0, m - 0.5) / 0.35) * (1 - env.cloud * 0.6) * val.shafts; if (sh > 0) { rt.shaft ||= makeRT(rt.w / 4, rt.h / 4); M.shaft.uniforms.tHalf.value = rt.half.texture; c.tShaft.value = rt.shaft.texture; M.shaft.uniforms.uS.value.set(x, y, 1, R.snap > 0 || !R.shaftOn || !taa ? 1 : 1 - Math.exp(-dt / 0.13)); M.shaft.uniforms.uN2.value = taa ? f % 64 : 0; M.shaft.uniforms.uAsp.value = rt.w / rt.h; draw(renderer, M.shaft, rt.shaft); } } } R.shaftOn = sh > 0;
    u.tCol.value = dbg.value === 24 || dbg.value === 25 || (dbg.value && dbg.value < 20) ? rt.scn.texture : img.texture; c.tBloom.value = low; c.tExp.value = exp[0].texture; c.uT.value = val.grain > 0 ? env.elapsed % 97 : 0; c.uG0.value.set(2 ** val.exposure, val.bloom * (1 + 0.6 * night), val.vignette, val.grain * (1 + night)); c.uG1.value.set(val.contrast, val.saturation, val.temperature, val.tint); c.uG2.value.set(val.sharpen * (taa || !rt.toScreen ? 1 : 0.5), sh, val.letterbox > 0.5 ? Math.min(1, rt.w / rt.h / 2.39) : 2, 0); c.uG3.value.set(0, 1, 0.58, 0);
    // the last steps work on the finished colours: smooth edges where nothing else did, enlarge where the picture is smaller than the canvas
    const ldr = (i) => (rt.ldr ||= [])[i] ||= makeRT(rt.w, rt.h, { type: THREE.UnsignedByteType }), aa = params.has('fxaa') ? params.get('fxaa') === '1' : !taa; if (aa || !rt.toScreen) { let t = ldr(0); draw(renderer, M.comp, t); if (aa) { const to = rt.toScreen ? null : ldr(1); M.fxaa.uniforms.tCol.value = t.texture; draw(renderer, M.fxaa, to); t = to; } if (!rt.toScreen) { M.up2.uniforms.tCol.value = t.texture; draw(renderer, M.up2, null); } } else draw(renderer, M.comp, null);
    u.tCol.value = null; u.tAO.value = null; if (taa) [rt.res, rt.alt] = [rt.alt, rt.res]; gov.end(ctx.engine.dt || dt); R.gpuMs = gov.gpu; R.frameMs = gov.frame;
  }
  // With several samples per point a face may cover a sample but not the middle, where its colour is worked out: position and normal would be read outside the face, and folds of clothes sparkled. centroid reads them where the face really is. In the same folds a face just turned away has a smooth normal that still looks at us: turning that round lit it from behind.
  const inside = (t) => t.replace(/#include <(normal_pars_(?:vertex|fragment))>/g, (_, n) => THREE.ShaderChunk[n]).replace(/^(\s*)varying /gm, '$1centroid varying ');
  if (ctx.quality.msaa) ctx.materials.addPatch({ name: 'samples', compile(s, r, m) { if (m.flatShading) return; s.vertexShader = inside(s.vertexShader); s.fragmentShader = inside(s.fragmentShader.replace('#include <normal_fragment_begin>', () => THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ?', 'gl_FrontFacing || dot( vNormal, vViewPosition ) > 0. ?'))); } });
  ctx.engine.setRenderer(render); events.on('teleport', () => { R.snap = 3; R.hist = 0; }); events.on('weather', () => { R.snap = Math.max(R.snap, 1); });
  const service = {
    list: () => SET.map(([name, label, min, max, step, , group]) => ({ name, label, min, max, step, value: service.get(name), group })), get: (n) => n === 'fov' ? camera.fov : val[n], reset() { for (const s of SET) service.set(s[0], s[5]); ownFov = null; },
    set(n, v) { if (n === 'fov') { camera.fov = +v; camera.updateProjectionMatrix(); return; } if (n in val) val[n] = +v; else console.warn('post: unknown setting', n); }, get photo() { return photo; }, set photo(v) { photo = !!v; }, focusAt(m) { val.focus = Math.max(0.3, m); }, governor: gov, get texture() { return rt?.half.texture; }, stats: R, debug(n) { dbg.value = DEBUG[n] || 0; ctx.services.get('lighting')?.debug(n); },
  };
  ctx.services.provide('post', service); return { service };
}
