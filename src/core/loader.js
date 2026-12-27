import * as THREE from 'three';
import { offMap } from './util.js';
const BASE = import.meta.env?.BASE_URL ?? './';
export const url = (p) => new URL(BASE + p, document.baseURI).href;

/** fetch a gzip'd binary under public/ -> ArrayBuffer (null on 404 / missing). */
export async function loadBin(path, signal) {
  if (offMap(path)) return null;
  const r = await fetch(url(path), { signal });
  if (!r.ok || (r.headers.get('content-type') || '').includes('text/html')) return null;
  const buf = await r.arrayBuffer(), u = new Uint8Array(buf, 0, Math.min(2, buf.byteLength));
  if (u[0] !== 0x1f || u[1] !== 0x8b) return buf;             // served already decompressed
  return new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}
const T = { u8: Uint8Array, i8: Int8Array, u16: Uint16Array, i16: Int16Array, u32: Uint32Array, i32: Int32Array, f32: Float32Array };
/** Decode pipeline/common.py pack_arrays(): returns {meta, <name>: TypedArray...} */
export function unpack(buf) {
  if (!buf) return null;
  const n = new DataView(buf).getUint32(0, true), h = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n)));
  const out = { meta: h.meta };
  for (const k in h.arrays) { const [t, o, c] = h.arrays[k]; out[k] = new T[t](buf, 4 + n + o, c); }
  return out;
}
export const loadPack = async (path, signal) => unpack(await loadBin(path, signal));
const jsonCache = new Map();
export function loadJSON(path) {
  if (!jsonCache.has(path)) jsonCache.set(path, fetch(url(path)).then(r => (r.ok && !(r.headers.get('content-type') || '').includes('text/html')) ? r.json() : null).catch(() => null));
  return jsonCache.get(path);
}

export class Assets {
  constructor(renderer) { this.renderer = renderer; this.cache = new Map(); this.loader = new THREE.TextureLoader(); }
  /** texture under public/textures/. opts {srgb, repeat, aniso, flipY}. Cached and shared: never mutate it. */
  texture(path, { srgb = false, repeat = true, aniso = 8, flipY = true } = {}) {
    const key = path + srgb + repeat + flipY;
    if (!this.cache.has(key)) {
      const t = this.loader.load(url('textures/' + path), undefined, undefined, () => console.warn('missing texture', path));
      t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.flipY = flipY;
      if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = Math.min(aniso, this.renderer.capabilities.getMaxAnisotropy());
      this.cache.set(key, t);
    }
    return this.cache.get(key);
  }
  /** PBR set from the shared library: public/textures/pbr/<name>/{color,normal,arm}.jpg (see public/textures/pbr/index.json).
   *  arm = AO(r) roughness(g) metalness(b). Returns MeshStandardMaterial-ready props; sizes in index.json `metres`. */
  pbr(name) {
    const p = `pbr/${name}/`, arm = this.texture(p + 'arm.jpg');
    return { map: this.texture(p + 'color.jpg', { srgb: true }), normalMap: this.texture(p + 'normal.jpg'), aoMap: arm, roughnessMap: arm, metalnessMap: arm, roughness: 1, metalness: 1 };
  }
}
