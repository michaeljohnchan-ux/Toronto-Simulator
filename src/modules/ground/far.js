import * as THREE from 'three';
import { RANGE, TILE } from '../../core/util.js';
/** Horizon terrain: 1 km patches instanced at three densities, heights from the 64 m grid, colour from Sentinel-2. Patches with a loaded LOD0/1 tile are left out. Mirrored beyond the city so land runs to the horizon. */
export async function createFar(ctx, uni) {
  const C = ctx.terrain.coarse, w = C.meta.w, h = C.meta.hgt, H = new Float32Array(w * h); for (let i = 0; i < H.length; i++) H[i] = C.h[i] * .02;
  const tH = new THREE.DataTexture(H, w, h, THREE.RedFormat, THREE.FloatType); tH.needsUpdate = true;
  const [M, col, lum] = await Promise.all([ctx.loadPack('data/ground/far.bin'), ...['far.webp', 'far_l.webp'].map(f => new THREE.TextureLoader().loadAsync(ctx.url('data/ground/' + f)).catch(() => null))]);
  col.colorSpace = THREE.SRGBColorSpace; col.flipY = false; col.wrapS = col.wrapT = THREE.MirroredRepeatWrapping; col.anisotropy = 8; lum.format = THREE.RedFormat; lum.flipY = false; lum.wrapS = lum.wrapT = THREE.MirroredRepeatWrapping; lum.anisotropy = 8;
  const X0 = M.meta.x0, Z0 = M.meta.z0, sx = M.meta.w * 16, sz = M.meta.h * 16; uni.gFar.value = col; uni.gFarT.value.set(X0, Z0, 1 / sx, 1 / sz);
  const tM = new THREE.DataTexture(M.m, M.meta.w, M.meta.h, THREE.RedFormat); tM.wrapS = tM.wrapT = THREE.MirroredRepeatWrapping; tM.minFilter = THREE.LinearMipmapLinearFilter; tM.magFilter = THREE.LinearFilter; tM.generateMipmaps = true; tM.unpackAlignment = 1; tM.needsUpdate = true;
  const mat = new THREE.MeshStandardMaterial({ roughness: .95, metalness: 0 }); mat.name = 'groundFar'; const u = { fH: { value: tH }, fC: { value: col }, fL: { value: lum }, fM: { value: tM }, fT: uni.gFarT };
  mat.onBeforeCompile = (s) => { Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nuniform highp sampler2D fH; in vec2 aO; in float aSk; out vec2 vFW; ivec2 fsz=ivec2(${w},${h}); float hAt(ivec2 p){ ivec2 n=fsz*2; p=((p%n)+n)%n; p=ivec2(p.x<fsz.x?p.x:n.x-1-p.x,p.y<fsz.y?p.y:n.y-1-p.y); return texelFetch(fH,p,0).r; }`)
      .replace('#include <beginnormal_vertex>', `vec2 fw=position.xz+aO; ivec2 fi=ivec2(floor((fw-vec2(${X0}.,${Z0}.))/64.+.5)); float h0=hAt(fi); vec3 objectNormal=normalize(vec3(hAt(fi-ivec2(1,0))-hAt(fi+ivec2(1,0)),128.,hAt(fi-ivec2(0,1))-hAt(fi+ivec2(0,1))));`)
      .replace('#include <begin_vertex>', 'vec3 transformed=vec3(fw.x,h0-.6-aSk*30.,fw.y); vFW=fw;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nin vec2 vFW; uniform sampler2D fC; uniform sampler2D fL; uniform sampler2D fM; uniform vec4 fT;')
      .replace('#include <map_fragment>', '#include <map_fragment>\nvec2 fuv=(vFW-fT.xy)*fT.zw; if(texture(fM,fuv).r>.5) discard; float fl=texture(fL,fuv).r*2.; diffuseColor.rgb=texture(fC,fuv).rgb*.5*mix(1.,fl,.75);'); };
  mat.customProgramCacheKey = () => 'groundFar2'; ctx.materials.register(mat);
  const patchGeo = (n) => { const P = [], S = [], I = [], st = TILE / n; for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) { P.push(i * st, 0, j * st); S.push(0); } const id = (i, j) => j * (n + 1) + i; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) I.push(id(i, j), id(i, j + 1), id(i + 1, j + 1), id(i, j), id(i + 1, j + 1), id(i + 1, j));
    const ring = []; for (let i = 0; i < n; i++) ring.push([i, 0]); for (let j = 0; j < n; j++) ring.push([n, j]); for (let i = n; i > 0; i--) ring.push([i, n]); for (let j = n; j > 0; j--) ring.push([0, j]); const b = P.length / 3; for (const [i, j] of ring) { P.push(i * st, 0, j * st); S.push(1); } for (let k = 0; k < ring.length; k++) { const q = (k + 1) % ring.length, a = id(...ring[k]), c = id(...ring[q]); I.push(a, c, b + q, a, b + q, b + k); }
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(P.length), 3)); g.setAttribute('aSk', new THREE.Float32BufferAttribute(S, 1)); g.setIndex(I); return g; };
  const PADX = 16, PADZ = 16, all = []; for (let tz = RANGE.tz0 - PADZ; tz <= RANGE.tz1; tz++) for (let tx = RANGE.tx0 - PADX; tx <= RANGE.tx1 + PADX; tx++) all.push([tx, tz, tx + '_' + tz]);
  const lv = [16, 8, 2].map(n => { const g = patchGeo(n), a = new THREE.InstancedBufferAttribute(new Float32Array(all.length * 2), 2); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aO', a); g.instanceCount = 0; const m = new THREE.Mesh(g, mat); m.name = 'groundFar' + n; m.frustumCulled = false; m.receiveShadow = false; ctx.scene.add(m); return { g, a, n: 0 }; });
  const hid = new Map(); let dirty = true, lx = 1e9, lz = 1e9;
  return {
    hide(k, d) { const n = (hid.get(k) || 0) + d; n > 0 ? hid.set(k, n) : hid.delete(k); dirty = true; },
    water(x, z) { const i = Math.floor((x - X0) / 16), j = Math.floor((z - Z0) / 16); return i >= 0 && j >= 0 && i < M.meta.w && j < M.meta.h && M.m[j * M.meta.w + i] > 127; },
    update() { const p = ctx.camera.position; if (!dirty && Math.hypot(p.x - lx, p.z - lz) < 300) return; dirty = false; lx = p.x; lz = p.z; for (const l of lv) l.n = 0;
      for (const [tx, tz, k] of all) { if (hid.has(k)) continue; const d = Math.hypot((tx + .5) * TILE - p.x, (tz + .5) * TILE - p.z), l = lv[d < 7000 ? 0 : d < 15000 ? 1 : 2]; l.a.array[l.n * 2] = tx * TILE; l.a.array[l.n * 2 + 1] = tz * TILE; l.n++; }
      for (const l of lv) { l.g.instanceCount = l.n; l.a.needsUpdate = true; } },
  };
}
