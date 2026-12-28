/* LIGHTING. Everything a lit material gets for free through ctx.materials.register(mat, opts):
     key light: 1-4 stable cascades in one atlas with contact-hardening penumbra, then real building shadows from the lidar height field out to 6 km; cloud shadows
     up to 8 of the nearest registered local lights per pixel (street lamps, headlights, signs), beyond them baked lamp glow, city-wide lamp sprites
     canyon ambient: sky visibility per direction, bounce from sunlit streets and facades, occluded reflections (glass at street level mirrors "buildings", not sky)
     haze / fog, rain wetness with puddles, snow; screen-space reflections (post module, high / ultra)
   opts: wet, snow, lights, shadows, fog: false switches a feature off; wet / snow may be numbers 0..1 (e.g. snow:0.25 for a ploughed road). `translucent:true` lights back faces too (leaves).
   Adds at most 5 samplers: shadow atlas, light grid, city field, cloud shadow, previous frame (only where there is room).

   ctx.services.get('lighting'):
     addLight({x,y,z,color,intensity,range,dir?,cone?,penumbra?,nightOnly?=true}) -> {set({...}), remove()}   color hex | [r,g,b] linear; dir = way it shines; cone = half angle, rad
     addLights(key, [ {...}, ... ] | Float32Array(8 per light: x,y,z, r,g,b linear * intensity, range, flag 0 night omni / 1 always / 2 night downlight)), removeKey(key)
       UNITS: irradiance = intensity / distance^2 with the noon sun = 5. Street lamp at 9 m: 150, range 28. Pedestrian lamp at 4 m: 30, range 15. Lit shop window or sign: 10-25, range 8-10.
       Car headlight: 500 each (cone 0.4, range 45). Tail light 1.5, range 4. Traffic signal 4, range 8.
     glslFog + uniforms   for ShaderMaterials: add the string to the fragment shader, Object.assign(uniforms, lighting.uniforms), then  col = applyFog(col, worldPos)  (linear HDR, last step)
     depthMaterial(mat)   customDepthMaterial that repeats mat's vertex deformation (wind) and alpha test. Without deformation nothing is needed: instancing, skinning, map+alphaTest just work.
     setKeyShadow(false), debug(name), ambientAt? no. Query: ?debug=shadow|cascades|lights|skyvis|lampfield|wet|normal|sunfield|indirect|ssr|ao|depth|bloom|exposure|direct ; ?revz=0 disables reversed depth */
import * as THREE from 'three';
import * as G from './glsl.js';
import { U, uTs, set, setW, tier, DEBUG } from './shared.js';
import { Cascades } from './shadows.js';
import { LocalLights } from './lights.js';
import { Field } from './field.js';
import { CityLights } from './citylights.js';
export const order = 90;
const C = THREE.ShaderChunk, sleep = (s) => new Promise(r => setTimeout(r, s * 1000)), v3 = (a = 0, b = 0, c = 0) => new THREE.Vector3(a, b, c);

export default async function create(ctx) {
  const { renderer, scene, camera, env } = ctx, { events } = ctx, st = renderer.state.buffers.depth;
  // reversed float depth: 0.1 m to 60 km without z-fighting
  if (renderer.extensions.has('EXT_clip_control') && ctx.params.get('revz') !== '0') st.setReversed(true); else renderer.shadowMap.enabled = true;
  const dbg = DEBUG[ctx.params.get('debug')] || 0, S = { sky: ctx.services.get('sky'), rev: 0, debug: dbg, frame: 0, ssr: false, plain: !!ctx.area.simple, open: false, stale: true }, casc = new Cascades(ctx), lights = new LocalLights(ctx), field = new Field(ctx);
  const own = { ...U }, uniforms = () => ({ ...own, ...(S.sky?.uniforms || {}) });
  const fogGlsl = () => S.sky?.glsl ? G.fogFromSky(S.sky.glsl) : G.FOG_FALLBACK;
  // ---- the material patch ----
  const bump = () => { S.rev++; for (const m of ctx.materials.all) m.needsUpdate = true; };
  const room = (m) => { let n = 0; for (const k of ['map', 'normalMap', 'aoMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'alphaMap', 'bumpMap', 'lightMap', 'displacementMap', 'clearcoatMap', 'clearcoatNormalMap', 'clearcoatRoughnessMap', 'transmissionMap', 'thicknessMap', 'specularMap', 'sheenColorMap', 'iridescenceMap', 'anisotropyMap']) if (m[k]) n++; return 14 - n - (m.transmission > 0 ? 1 : 0) - (m.userData.samplers || 0); }; // 16 less env map and DFG table
  function compile(s, r, mat, o) {
    let f = s.fragmentShader; const lit = mat.isMeshStandardMaterial || mat.isMeshLambertMaterial || mat.isMeshPhongMaterial || mat.isMeshToonMaterial, q = ctx.quality, T = tier(q); Object.assign(s.uniforms, uniforms());
    const rep = (a, b) => { if (!f.includes(a)) return false; f = f.replace(a, () => b); return true; };
    if (!lit) {                    // unlit: haze only, needs its own varying
      if (!o.fog || !s.vertexShader.includes('#include <fog_vertex>') || !f.includes('#include <fog_fragment>') || !s.vertexShader.includes('#include <project_vertex>')) return;
      s.vertexShader = s.vertexShader.replace('#include <fog_pars_vertex>', 'varying vec3 vTsRel;').replace('#include <fog_vertex>', 'vTsRel=(vec4(mvPosition.xyz,0.)*viewMatrix).xyz;');
      const add = mat.blending === THREE.AdditiveBlending; if (!rep('#include <fog_pars_fragment>', 'varying vec3 vTsRel;\n' + fogGlsl())) return;
      rep('#include <opaque_fragment>', `#include <opaque_fragment>\n${add ? 'gl_FragColor.rgb*=tsFogT(cameraPosition,cameraPosition+vTsRel);' : 'gl_FragColor.rgb=tsFog(gl_FragColor.rgb,cameraPosition+vTsRel);'}`) || rep('#include <tonemapping_fragment>', `gl_FragColor.rgb=tsFog(gl_FragColor.rgb,cameraPosition+vTsRel);\n#include <tonemapping_fragment>`);
      rep('#include <fog_fragment>', ''); s.fragmentShader = f; return;
    }
    const std = !!mat.isMeshStandardMaterial, free = room(mat), hasF = free >= 1, hasS = o.shadows && free >= 2, hasL = o.lights && free >= 3 && !S.plain, hasC = o.shadows && free >= 4 && q.clouds > 0 && !!S.sky?.glslCloudShadow, hasR = std && S.ssr && free >= 5 && !o.noReflect, wx = (o.wet || o.snow) && !S.plain;
    const anchor = ['physical', 'lambert', 'phong', 'toon'].map(n => `#include <lights_${n}_fragment>`).find(a => f.includes(a)), lb = f.includes('#include <lights_fragment_begin>'); if (!anchor || !f.includes('#include <common>')) { console.warn('lighting: cannot patch', mat.name || mat.type); return; }
    f = f.replace('#include <fog_pars_fragment>', '').replace('#include <fog_fragment>', ''); s.vertexShader = s.vertexShader.replace('#include <fog_pars_vertex>', '').replace('#include <fog_vertex>', '');
    rep('#include <common>', '#include <common>\n' + G.HEAD + (o.fog ? fogGlsl() : '') + (hasS ? G.SHADOW(T) : '') + (hasF ? G.FIELD : '') + (hasL ? G.LOCAL : '') + (hasC ? S.sky.glslCloudShadow : '') + (hasR ? G.SSR(T > 2 ? 30 : 20) : ''));
    rep(anchor, `vec3 tsRel=(vec4(-vViewPosition,0.)*viewMatrix).xyz,tsW=cameraPosition+tsRel,tsNg=normalize((vec4(nonPerturbedNormal,0.)*viewMatrix).xyz),tsLocalSum=vec3(0.); float tsSun=1.,tsSsrA=0.; int tsCa=0; ${S.plain ? 'const bool tsNight=false' : 'bool tsNight=uTs[1].w>.02'};
      ${hasF ? 'TsField tsF=tsFieldAt(tsW.xz+tsNg.xz*3.,tsNight); vec4 tsV=tsVisAt(tsF,tsW.y);' : ''}
      ${wx ? G.WEATHER(+o.wet, +o.snow, std, hasF) : ''}
      ${hasS || hasF ? `if(uTs[0].w>.5${o.translucent ? '' : '&&dot(tsNg,uTs[0].xyz)>-.02'}){ ${hasS ? `tsSun=tsShadow(tsW-uTs[21].xyz,${o.translucent ? 'faceforward(tsNg,-uTs[0].xyz,tsNg)' : 'tsNg'},tsCa);` : 'tsSun=-1.; tsCa=9;'}
        if(tsSun<0.){ tsSun=1.; ${hasF ? 'tsSun=mix(1.,smoothstep(tsF.i.z-max(1.,uTs[24].w*.12),tsF.i.z+max(1.5,uTs[24].w*.2),tsW.y),tsF.w);' : ''} } ${hasC ? 'tsSun*=skyCloudShadow(tsW);' : ''} }` : ''}
      ${anchor}`);
    if (lb) {
      let c = C.lights_fragment_begin.replace(/#if \( NUM_SUN_LIGHTS > 0 \|\| NUM_DIR_LIGHTS > 0 \|\|[^\n]*/, '#if 1');
      c = c.replace('getDirectionalLightInfo( directionalLight, directLight );', 'getDirectionalLightInfo( directionalLight, directLight );\n if(dot((vec4(directLight.direction,0.)*viewMatrix).xyz,uTs[0].xyz)>.999) directLight.color*=tsSun;');
      if (hasL) c = c.replace('#if ( NUM_RECT_AREA_LIGHTS > 0 )', G.LOCAL_MAIN + '\n#if ( NUM_RECT_AREA_LIGHTS > 0 )'); rep('#include <lights_fragment_begin>', c);
    }
    if (hasF) rep('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
      { vec3 N=normalize((vec4(normal,0.)*viewMatrix).xyz); float gy=tsF.i.x,Ho=max(tsF.i.y,1.),wG=.5-.5*N.y,sf=tsF.w; vec4 sV=1.-sqrt(clamp(1.-tsV,0.,1.)); vec2 n2=N.xz*N.xz; float hs=n2.x+n2.y+1e-4;
        float vH=((N.x>0.?sV.x:sV.y)*n2.x+(N.z>0.?sV.z:sV.w)*n2.y)/hs,vU=dot(tsV,vec4(.25)),vis=mix(vH,vU,clamp(N.y*.8+.2,0.,1.)); vis=mix(1.,vis,sf);
        float can=tsF.i.w<1.?tsF.i.w:0.,dk=tsF.i.w>1.5&&tsW.y<gy+tsF.i.w-.6?1.:0.; vis*=mix(1.,.55,can*sf*smoothstep(9.,4.,tsW.y-gy)*max(N.y,.4)); vis*=mix(1.,.22,dk*sf);
        float lit=mix(1.,clamp(1.-(tsF.i.z-gy)/max(Ho,4.),0.,1.),sf),gl=mix(1.,mix(max(uTs[28].z,smoothstep(3.,45.,tsW.y-gy)),1.,smoothstep(3.,-3.,tsF.i.z-gy)),sf); /* light the ground sends up: where it lies in shadow only the sky's share, but from high up one looks past that shadow */ vec3 bnc=uTs[3].rgb+uTs[25].rgb*(.12+.88*lit);
        #if defined( RE_IndirectDiffuse )
          irradiance*=(1.-wG)*vis+wG*gl; irradiance+=bnc*(1.-wG)*(1.-vis); irradiance=mix(irradiance,dot(irradiance,vec3(.3,.6,.1))*vec3(1.,1.,.98),uTs[28].w); /* a camera set for daylight, and warm walls and ground all round: shade is far less blue than the sky */
          if(tsNight){ vec3 lf=uTs[26].rgb*tsF.lamp.x+uTs[27].rgb*tsF.lamp.y; float far=clamp((length(tsRel)-uTs[26].w)*uTs[27].w,0.,1.),hy=max(0.,tsW.y-gy); float up=clamp(N.y,0.,1.); vec3 bn=lf*sf*mix(.34,.2,up)*exp(-hy*.035); lf*=exp(-hy*.09)*mix(.32,1.,up)*sf; irradiance+=mix(bn,lf,far)+vec3(.15,.14,.14)*uTs[1].w*mix(.55,1.,vis); }
        #endif
        #if defined( RE_IndirectSpecular ) && defined( STANDARD )
          vec3 Rw=(vec4(reflect(-geometryViewDir,normal),0.)*viewMatrix).xyz; vec2 r2=Rw.xz*Rw.xz; float rh=r2.x+r2.y+1e-5,vd=((Rw.x>0.?tsV.x:tsV.y)*r2.x+(Rw.z>0.?tsV.z:tsV.w)*r2.y)/rh,te=sqrt(max(1./max(vd,.004)-1.,0.)),tr=Rw.y/sqrt(rh),sp=mix(1.,smoothstep(te*(.75-.5*material.roughness)-.04-.3*material.roughness,te*(1.15+.6*material.roughness)+.06+.2*material.roughness,tr),sf*step(.01,te));
          vec3 occ=bnc*.24+vec3(.012,.010,.008)*uTs[1].w; if(Rw.y<0.) sp=mix(gl,1.,1.-sf); radiance=mix(occ,mix(radiance,vec3(dot(radiance,vec3(.3,.6,.1))),uTs[28].w*material.roughness*1.6),sp);
          ${hasR ? 'if(uTs[34].z>.5&&material.roughness<.4){ vec4 sr=tsSsr(tsRel+tsNg*.03,Rw,material.roughness); radiance=mix(radiance,sr.rgb,sr.a); tsSsrA=sr.a; }' : ''}
          #ifdef USE_CLEARCOAT
            clearcoatRadiance=mix(occ,clearcoatRadiance,sp);
          #endif
        #endif
      }`);
    // direct share in alpha for ambient occlusion in post, then haze
    const view = S.debug && S.debug < 20 ? `{ vec3 d=vec3(0.); int m=int(uTs[3].w); vec3 cc=tsCa==0?vec3(1,.2,.2):tsCa==1?vec3(.2,1,.2):tsCa==2?vec3(.3,.4,1):tsCa==3?vec3(1,1,.2):vec3(1,.2,1);
      if(m==1) d=vec3(tsSun); else if(m==2) d=cc*(.3+.7*tsSun); else if(m==3) d=tsLocalSum*.3; ${hasF ? 'else if(m==4) d=vec3(dot(tsV,vec4(.25))); else if(m==5) d=vec3(tsF.lamp,0.); else if(m==8) d=vec3(smoothstep(tsF.i.z-1.,tsF.i.z+1.,tsW.y));' : ''} else if(m==9) d=reflectedLight.indirectDiffuse; ${wx ? 'else if(m==6) d=vec3(tsWetA,tsPud,tsSnowA);' : ''} else if(m==7) d=(vec4(normal,0.)*viewMatrix).xyz*.5+.5; ${hasR ? 'else if(m==10) d=vec3(tsSsrA);' : ''} gl_FragColor.rgb=d; }` : '';
    rep('#include <opaque_fragment>', `#include <opaque_fragment>
      #ifdef OPAQUE
      { vec3 k=vec3(.2126,.7152,.0722); float a=dot(reflectedLight.indirectDiffuse+reflectedLight.indirectSpecular,k),t=max(dot(gl_FragColor.rgb,k),1e-6),fr=clamp(a/t,0.,1.); ${o.fog ? 'vec3 T=tsFogT(cameraPosition,tsW); fr*=T.g; gl_FragColor.rgb=tsFog(gl_FragColor.rgb,tsW);' : ''} gl_FragColor.a=uTs[4].x>.5?1.-fr:1.; }
      #else
      ${o.fog ? 'gl_FragColor.rgb=tsFog(gl_FragColor.rgb,tsW);' : ''}
      #endif
      ${view}`);
    s.fragmentShader = f;
  }
  function setup(mat) {
    if (mat.shadowSide === null) mat.shadowSide = THREE.DoubleSide;
    const k = mat.customProgramCacheKey; mat.customProgramCacheKey = () => `${k.call(mat)}|ts${S.rev}|${mat.isMeshStandardMaterial ? room(mat) : 0}|${mat.userData.regOpts?.translucent ? 1 : 0}|${+S.plain}`;
  }
  /* ---- programs ----
     In a simple area lit materials come in two versions: 'plain' leaves out what does nothing on a dry day (rain and snow, lamp glow, the loop over local lights), which is more than half of the shader. The full one is built in the
     background as soon as dusk, rain or a lamp is near, and takes over when it is ready, so nothing stops for it. While the start page is up nothing is drawn: all programs are built side by side instead of one after the other. */
  const wall = () => !!globalThis.tosimWall?.up, need = () => !ctx.area.simple || env.night > 0.0005 || env.rain > 0 || env.snowfall > 0 || env.wet > 0.001 || env.snow > 0.001 || lights.active.length > 0; let coming = null, next = false, shown = 0, late = 0; const spare = [];
  function build(plain) {
    const old = S.plain, t = renderer.getRenderTarget(), n = renderer.info.programs, had = new Set(n), seen = scene.visible; S.plain = plain; scene.visible = true; renderer.setRenderTarget(casc.map); if (plain !== old) for (const m of ctx.materials.all) m.needsUpdate = true;
    try { renderer.compile(scene, camera); } catch (e) { console.warn('lighting: programs', e); } renderer.setRenderTarget(t); scene.visible = seen; S.plain = old; if (plain !== old) for (const m of ctx.materials.all) m.needsUpdate = true; return n.filter(p => !had.has(p));
  }
  const done = (L) => { while (L.length && L[L.length - 1].isReady()) L.pop(); return !L.length; };
  function programs(dt) {
    if (!S.open) {      // start page
      if (S.stale) { S.stale = false; (coming ||= []).push(...build(S.plain = !need())); if (ctx.engine.loaded && ctx.area.simple) spare.push(...build(!S.plain)); /* the other version too, but nobody waits for it */ } late += ctx.engine.loaded ? dt : 0; const ok = ctx.engine.loaded && done(coming || []) || late > 9;
      if (!ok && wall()) { scene.visible = false; return; } scene.visible = true; if (!shown++) events.emit('weather', env.weather);      /* the eye adapts at once to what now appears */ if (ctx.engine.loaded && shown > 4) { S.open = true; coming = null; } return;
    }
    const plain = !need(); if (coming) { if (done(coming)) { coming = null; if (S.plain !== next) { S.plain = next; for (const m of ctx.materials.all) m.needsUpdate = true; } } } else if (plain !== S.plain) { next = plain; coming = [...build(plain), ...spare]; }
  }
  events.on('load', () => { S.stale = true; }); events.on('loaded', () => { S.stale = true; }); ctx.tiles.holds.push(() => !S.open);
  // unregistered lit materials would miss everything: adopt them
  const seen = new WeakSet(); function adopt() { scene.traverse(o => { const m = o.material; if (!m || seen.has(o)) return; seen.add(o); for (const x of Array.isArray(m) ? m : [m]) if (!ctx.materials.all.has(x) && (x.isMeshStandardMaterial || x.isMeshLambertMaterial || x.isMeshPhongMaterial)) { console.warn('lighting: material was not registered:', x.name || o.name || o.parent?.name || x.type); ctx.materials.register(x); x.needsUpdate = true; } }); }

  // ---- service, available at once (glslFog gets the sky's haze as soon as that module is up) ----
  const service = {
    /** a mesh drawn only into the shadow maps, see Cascades.slot */ shadowSlot: (o) => casc.slot(o),
    addLight: (p) => lights.add(p), addLights: (k, a) => lights.addMany(k, a), removeKey: (k) => lights.removeKey(k), get lightCount() { return lights.count; }, get activeLights() { return lights.active.length; },
    get glslFog() { return fogGlsl() + '\n#ifndef TS_APPLYFOG\n#define TS_APPLYFOG\nvec3 applyFog(vec3 c,vec3 worldPos){ return tsFog(c,worldPos); }\n#endif\n'; }, get uniforms() { return uniforms(); },
    depthMaterial(mat) { const d = new THREE.MeshDepthMaterial({ map: mat.map, alphaMap: mat.alphaMap, alphaTest: mat.alphaTest, side: THREE.DoubleSide }), src = mat.userData.ownCompile || mat.onBeforeCompile;
      d.onBeforeCompile = (s, r) => { const t = { vertexShader: s.vertexShader, fragmentShader: C.common, uniforms: s.uniforms, defines: {} }; const saved = ctx.materials.patches; ctx.materials.patches = []; try { src.call(mat, t, r); } finally { ctx.materials.patches = saved; } s.vertexShader = t.vertexShader; }; d.customProgramCacheKey = () => 'depth|' + mat.customProgramCacheKey(); return d; },
    setKeyShadow(v) { S.noShadow = !v; }, debug(n) { S.debug = DEBUG[n] || 0; bump(); }, shadows: casc, field, internal: S,
    /** post module: reflections against its previous frame */ setSSR(on) { if (S.ssr !== on) { S.ssr = on; bump(); } },
    /** 0..1 how much sun reaches a point (height field only; cheap, for gameplay / audio / sprites) */ get reversedDepth() { return st.getReversed(); },
  };
  ctx.services.provide('lighting', service);
  if (!S.sky) await Promise.race([ctx.services.when('sky'), new Promise(r => events.on('load', d => d.name === 'sky' && r())), new Promise(r => events.on('loaded', r)), sleep(12)]);
  S.sky = ctx.services.get('sky');
  ctx.materials.addPatch({ name: 'lighting', setup, compile }); scene.traverse(o => { if (o.material) for (const m of [].concat(o.material)) m.needsUpdate = true; });
  events.on('quality', q => { casc.build(q); lights.quality(q); field.build(q); bump(); }); events.on('teleport', () => { casc.force = true; lights.snap = true; S.snap = true; });
  const city = new CityLights(ctx, service), fallback = { dir: v3(0, 1, 0), col: new THREE.Color(), amb: new THREE.Color(0.3, 0.4, 0.55) }, fwd = v3(), pos = v3(), O = v3(), tgt = v3(); let sun = null, first = 30;

  return {
    service, lights, get busy() { return !field.city; },
    update(dt) {
      const u = env.uniforms, f = S.frame++; if (f % 60 === 5) adopt(); if (!S.sky && f % 30 === 0 && (S.sky = ctx.services.get('sky'))) bump();
      if (!sun?.parent) { sun = S.sky?.sunLight || null; if (!sun) scene.traverse(o => { if (!sun && o.isDirectionalLight) sun = o; }); if (sun) sun.castShadow = false; }
      camera.updateMatrixWorld(); pos.setFromMatrixPosition(camera.matrixWorld); fwd.set(0, 0, -1).transformDirection(camera.matrixWorld);
      const d = fallback.dir, col = fallback.col; if (sun) { d.setFromMatrixPosition(sun.matrixWorld).sub(tgt.setFromMatrixPosition(sun.target.matrixWorld)).normalize(); col.copy(sun.color).multiplyScalar(sun.intensity); } else { d.copy(env.sunDir); col.setRGB(0, 0, 0); }
      const I = Math.max(col.r, col.g, col.b); casc.on = I > 0.004 && !S.noShadow && ctx.params.get('shadows') !== '0'; casc.want.copy(d); if (first > 0) { first--; casc.force = true; }
      const amb = S.sky?.ambientColor ? fallback.amb.copy(S.sky.ambientColor) : fallback.amb.copy(u.uSkyColor.value).multiplyScalar(1 - 0.9 * env.night), sinE = Math.max(d.y, 0), cosE = Math.sqrt(1 - sinE * sinE);
      set(0, d.x, d.y, d.z, casc.on ? 1 : 0); set(1, col.r, col.g, col.b, env.night); set(2, u.uWet.value, u.uSnow.value, u.uRain.value, env.elapsed % 3600);
      const kA = Math.PI * 0.30, kS = 0.30 * (0.32 * cosE + 0.18 * sinE); set(3, amb.r * kA * 1.03, amb.g * kA, amb.b * kA * 0.94, S.debug); set(25, col.r * kS * 1.04, col.g * kS, col.b * kS * 0.92, sinE / Math.max(cosE, 1e-3));
      set(4, 0, S.jitter ? f % 64 : 0, casc.far || ctx.quality.shadowFar); const n = env.lightsOn ? env.night : 0, g0 = Math.min(lights.cut, 300); set(26, 3.8 * n, 3.15 * n, 2.4 * n, g0 * 0.75); set(27, 3.2 * n, 3.1 * n, 2.9 * n, 1 / (g0 * 0.4 + 20)); const sk = (amb.r + amb.g + amb.b) / 3, sg = (col.r + col.g + col.b) / 3 * sinE / Math.PI; set(28, u.uFogDensity.value, 1 / 1100, Math.max(0.3, sk / Math.max(sk + sg, 1e-4)), (1 - env.night) * (0.55 - 0.1 * (S.sky?.state?.over ?? 0))); set(36, env.wind.x, env.wind.y, 0, 0);
      field.update(pos, d, S.snap); O.set(Math.round(pos.x / 16) * 16, Math.round(pos.y / 16) * 16, Math.round(pos.z / 16) * 16); if (!casc.on) set(21, O.x, O.y, O.z); lights.update(dt, pos, fwd, O); city.update(dt, pos); S.snap = false; programs(dt); if (!ctx.services.get('post')) renderer.toneMappingExposure = S.sky?.exposure ?? 1;
    },
  };
}
