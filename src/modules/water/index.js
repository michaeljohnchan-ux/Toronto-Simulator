/* WATER. Lake Ontario to the horizon (one CDLOD draw call at y = 0), inland rivers / ponds / pools / creeks, planar skyline reflection, wakes, ice.
   services.water = { isWater(x,z), surfaceY(x,z,t?), depthAt(x,z), lakeSDF(x,z), flowAt(x,z), wakes } : surfaceY includes waves and is null on land.
   Objects can opt out of the reflection pass with object.userData.reflect = false, or force themselves in with true. */
import * as THREE from 'three';
import { RANGE, clamp, smoothstep } from '../../core/util.js';
import { WaterData } from './data.js';
import { Waves } from './waves.js';
import { Lake } from './lake.js';
import { Inland } from './inland.js';
import { Reflection } from './reflect.js';
import { LAKE_VERT, INLAND_VERT, FRAG } from './shader.js';

export const order = 90;      // after the player moved the camera
export default async function create(ctx) {
  const { scene, camera, env, renderer } = ctx, low = ctx.quality.name === 'low', D = new WaterData(ctx); await D.init(); const W = new Waves(ctx);
  const blank = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1); blank.needsUpdate = true; const blankCube = new THREE.WebGLCubeRenderTarget(2);
  const eu = env.uniforms, U = { ...D.uniforms, ...W.uniforms, uCam: { value: new THREE.Vector3() }, uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSunColor: eu.uSunColor, uSkyColor: eu.uSkyColor, uHorizonColor: eu.uHorizonColor, uTime: { value: 0 }, uNight: eu.uNight, uRain: eu.uRain, uSnow: eu.uSnow, uIce: { value: 0 }, uSeason: { value: 0 }, uRevZ: { value: 0 }, uWvAni: { value: 1 },
    uEnv: { value: blankCube.texture }, uEnvI: { value: new THREE.Vector2(1, 0) }, uRefl: { value: blank }, uReflD: { value: blank }, uReflM: { value: new THREE.Matrix4() }, uReflI: { value: new THREE.Matrix4() }, uReflP: { value: new THREE.Vector4() }, uWake: { value: blank }, uWakeR: { value: new THREE.Vector4() }, uFogDensity: eu.uFogDensity };
  const defs = { NTX: RANGE.tx1 - RANGE.tx0 + 1, NTZ: RANGE.tz1 - RANGE.tz0 + 1, TX0: RANGE.tx0, TZ0: RANGE.tz0, GRID: (low ? 12 : 20).toFixed(1), GEOM_FAR: low ? '160.' : '420.', RSAMP: low ? 4 : 7 };
  const mk = (vs, d) => { const m = new THREE.ShaderMaterial({ name: 'water', glslVersion: null, vertexShader: vs, fragmentShader: FRAG, uniforms: { ...U, uTile: { value: new THREE.Vector3() } }, defines: { ...defs, ...d } }); m.userData.water = true; return m; };
  const mats = [mk(LAKE_VERT, {}), mk(INLAND_VERT, { INLAND: 1 }), mk(INLAND_VERT, { INLAND: 1, FAR_MESH: 1 })];
  // haze and cloud shadow come from lighting (preferred) or sky; swapped in when they appear
  const bind = () => { const L = ctx.services.get('lighting'), S = ctx.services.get('sky'); let decl = '', fog = '{ float t=exp(-dist*uFogDensity); c=c*t+uHorizonColor*(1.-t); }', un = {}, cloud = ''; decl = 'uniform float uFogDensity;\n';
    if (L?.glslFog) { decl += L.glslFog; fog = 'c=applyFog(c,vW);'; Object.assign(un, L.uniforms); if (S) Object.assign(un, S.uniforms); } else if (S?.glsl) { decl += S.glsl; fog = 'c=skyApplyFog(c,vW,uCam);'; Object.assign(un, S.uniforms); }
    if (S?.glslCloudShadow) { if (!decl.includes('skyCloudShadow')) decl += S.glslCloudShadow; cloud = 'cs=skyCloudShadow(vW);'; Object.assign(un, S.uniforms); }
    // the fog chunk may declare uniforms this shader already has
    const own = new Set([...FRAG.matchAll(/uniform\s+(?:highp\s+)?\w+\s+([^;]+);/g)].flatMap(m => m[1].split(',').map(s => s.trim().replace(/\[.*/, '')))); decl = decl.replace(/uniform\s+((?:highp\s+|mediump\s+)?\w+)\s+([^;]+);/g, (m, t, v) => { const k = v.split(',').map(s => s.trim()).filter(s => !own.has(s.replace(/\[.*/, ''))); return k.length ? `uniform ${t} ${k.join(',')};` : ''; });
    for (const m of mats) { m.fragmentShader = FRAG.replace('/*FOGDECL*/', decl).replace('/*FOG*/', fog).replace('/*CLOUDSHADOW*/', cloud); for (const k in un) if (!(k in m.uniforms)) m.uniforms[k] = un[k]; m.needsUpdate = true; } };
  bind(); ctx.services.when('lighting').then(bind); ctx.services.when('sky').then(bind);
  const lake = new Lake(D, mats[0], low); scene.add(lake.mesh); const inland = new Inland(ctx, D, mats[1], mats[2]);

  const service = {
    data: D, waves: W, uniforms: U,
    isWater: (x, z) => D.lakeSDF(x, z) > 0 || !!D.inlandAt(x, z),
    lakeSDF: (x, z) => D.lakeSDF(x, z),
    /** water surface height incl. waves, or null on land */
    surfaceY(x, z) { const s = D.lakeSDF(x, z); if (s > 0) return W.height(x, z, D.fetchAt(x, z, env.wind.x, env.wind.y)) * clamp(s / 9, .12, 1); const i = D.inlandAt(x, z); return i ? i.y : null; },
    depthAt(x, z) { const s = D.lakeSDF(x, z); if (s > 0) { const soft = D.softAt(x, z), wall = .7 + 7 * smoothstep(0, 14, s), beach = s * .035; return wall + (Math.min(beach, 60) - wall) * smoothstep(.25, .6, soft); } const i = D.inlandAt(x, z); return i ? (i.kind === 0 ? 1.9 : i.kind === 2 ? 1.6 : 3) * (1 - Math.exp(-i.sd / 5)) + .05 : 0; },
    flowAt(x, z) { const i = D.inlandAt(x, z); return i ? [i.fx, i.fz] : [0, 0]; },
  };
  ctx.services.provide('water', service);
  const inst = { busy: true, reflect: new Reflection(ctx, D, U, lake), service, lake, inland, mats, update(dt) {
    const cam = camera; inland.update(cam.position); inst.busy = !W.ready || inland.busy; U.uCam.value.copy(cam.position); U.uTime.value = (U.uTime.value + dt) % 7200; W.update(dt, ctx, cam.position); U.uWvAni.value = W.aniso || 1;
    U.uSunDir.value.copy(ctx.services.get('sky')?.sunLight ? inst.key(ctx.services.get('sky').sunLight) : env.sunDir); const e = scene.environment;
    if (e?.isCubeTexture || e?.isPMREMTexture) { U.uEnv.value = e; U.uEnvI.value.set(scene.environmentIntensity, Math.max(0, (e.mipmaps?.length || 1) - 1)); }
    const mo = env.date.getMonth(); U.uSeason.value = mo > 8 || mo < 3 ? 1 : 0; U.uIce.value = mo > 10 || mo < 3 ? smoothstep(.45, .8, env.snow) : 0;
    cam.updateMatrixWorld(); const agl = cam.position.y - ctx.heightAt(cam.position.x, cam.position.z), inlandView = agl < 25 && D.lakeSDF(cam.position.x, cam.position.z) < -350; lake.update(cam, inlandView ? .5 : 1); if (inland.far) inland.far.visible = agl > 20; U.uRevZ.value = renderer.state.buffers.depth.getReversed() ? 1 : 0; inst.reflect?.update(dt); inst.wakes?.update(dt);
  }, key(l) { return inst._k ||= new THREE.Vector3(), inst._k.copy(l.position).sub(l.target.position).normalize(); } };
  return inst;
}
