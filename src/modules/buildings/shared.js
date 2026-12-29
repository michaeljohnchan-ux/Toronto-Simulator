// Uniforms shared by the tile uber-material and every createFacade() material: wall texture arrays, city height map, options.
import * as THREE from 'three';
import { LAYERS } from './consts.js';
import { url } from '../../core/loader.js';
let S = null;
const arr = (data, size, n, srgb) => { const t = new THREE.DataArrayTexture(data, size, size, n); t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t; };
export function sharedUniforms(ctx) {
  if (S) return S; const n = LAYERS.length, u = ctx.env.uniforms, q = ctx.quality, a = new Uint8Array(4 * n).fill(200), b = new Uint8Array(4 * n); for (let i = 0; i < n; i++) b.set([128, 128, 255, 0], i * 4);
  const city = new THREE.DataTexture(new Uint8Array(4), 1, 1); city.needsUpdate = true;
  S = { bTexC: { value: arr(a, 1, n, true) }, bTexN: { value: arr(b, 1, n, false) }, bLay: { value: LAYERS.map(l => new THREE.Vector4(1.8, 1.8, 1.8, 1 / l[1])) }, bCity: { value: city }, bCityO: { value: new THREE.Vector4(0, 0, 1, 0) }, bOpt: { value: new THREE.Vector4(1, 16, 1, 12) }, bOwnAo: { value: 1 },
    uNight: u.uNight, uTime: u.uTime, uWet: u.uWet, uSnow: u.uSnow, uSunDir: u.uSunDir, uSkyColor: u.uSkyColor, uHorizonColor: u.uHorizonColor };
  const opt = () => { const k = ctx.quality; S.bOpt.value.x = k.interior ? 1 : 0; S.bOpt.value.y = [0, 14, 24][k.reflections] ?? 14; }; opt(); ctx.events.on('quality', opt);
  ctx.services.when('lighting').then(() => { S.bOwnAo.value = 0; }); S.ready = false; (async () => { const idx = await ctx.loadJSON('textures/pbr/index.json').catch(() => null); LAYERS.forEach((l, i) => { const m = idx?.[l[0]]?.metres; if (m) S.bLay.value[i].w = 1 / m; });
    const size = Math.min(1024, Math.max(256, q.textures || 1024)), w = new Worker(new URL('./texworker.js', import.meta.url), { type: 'module' }); w.postMessage({ base: url('textures/pbr/'), layers: LAYERS.map(l => l[0]), size });
    w.onmessage = ({ data: d }) => { const an = Math.min(8, ctx.renderer.capabilities.getMaxAnisotropy()), c = arr(d.C, d.size, n, true), m = arr(d.M, d.size, n, false); c.anisotropy = an; m.anisotropy = Math.min(4, an); S.bTexC.value.dispose(); S.bTexN.value.dispose(); S.bTexC.value = c; S.bTexN.value = m; for (let i = 0; i < n; i++) { const v = S.bLay.value[i]; v.x = 1 / d.mean[i * 3]; v.y = 1 / d.mean[i * 3 + 1]; v.z = 1 / d.mean[i * 3 + 2]; } S.ready = true; w.terminate(); };
    w.onerror = (e) => { console.warn('buildings: texture worker', e.message); S.ready = true; }; })();
  return S;
}
export const uniformsOnly = (S) => { const { ready, ...u } = S; return u; };
