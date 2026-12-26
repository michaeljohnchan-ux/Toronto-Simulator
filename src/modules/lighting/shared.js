// State shared by the lighting and post modules. Every scalar the material patch needs lives in ONE vec4 array (one uniform upload per material).
import * as THREE from 'three';
export const N_TS = 48;
/* index map (vec4 each)
   0 key light dir xyz (world, towards the light), shadows on      1 key colour*intensity, night            2 wet, snow, rain, time (wrapped)
   3 canyon bounce from sky light, debug mode                      4 alpha carries direct share (1 while post renders), frame noise phase, distance where cascades end, field ready
   5..20 cascades: rows u,v,depth (relative to uTs[21].xyz) + (atlas x, atlas y, atlas scale, texel size m)
   21 shadow/light origin xyz, 1/atlas size                        22 light grid x0,z0 (rel. origin), 1/cell, light count
   23 field L0: x0,z0,1/size,texel m   24 field L1                 25 canyon bounce from sun light, tan(sun elevation)
   26 lamp field colour (warm), start distance                     27 lamp field colour (neutral), 1/fade range
   28 fallback fog: density, 1/H, -, -                              29 cascade count, penumbra per metre, cascade depth range m, -
   30..33 previous frame: camera-relative world -> clip            34 previous frame: buffer w,h, enabled, -            35 cam - prevCam            36 wind xz, -, - */
export const uTs = { value: new Float32Array(N_TS * 4) };
const white = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); white.needsUpdate = true;
export const U = { uTs, uTsShadow: { value: null }, uTsLights: { value: white }, uTsField: { value: white }, uTsPrev: { value: white } };
export const set = (i, x, y, z, w) => { const a = uTs.value, k = i * 4; a[k] = x; a[k + 1] = y; a[k + 2] = z; if (w !== undefined) a[k + 3] = w; };
export const setW = (i, w) => { uTs.value[i * 4 + 3] = w; };
export const tier = (q) => ({ low: 0, medium: 1, high: 2, ultra: 3 })[q.name] ?? 2;
export const DEBUG = { off: 0, shadow: 1, cascades: 2, lights: 3, skyvis: 4, lampfield: 5, wet: 6, normal: 7, sunfield: 8, indirect: 9, ssr: 10, ao: 20, depth: 21, bloom: 22, exposure: 23, direct: 24, raw: 25 };

/** Full-screen passes that leave three's state as they found it. */
const tri = new THREE.BufferGeometry(); tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), mesh = new THREE.Mesh(tri), sc = { m: new THREE.Vector4() };
mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; const scene = new THREE.Scene(); scene.matrixWorldAutoUpdate = false; scene.add(mesh);
export function pass(name, frag, uniforms = {}, defines = {}, extra = {}) {
  return new THREE.ShaderMaterial({ name, glslVersion: THREE.GLSL3, uniforms, defines, depthTest: false, depthWrite: false, blending: THREE.NoBlending, toneMapped: false, fog: false, ...extra,
    vertexShader: 'out vec2 uv0; void main(){ uv0=position.xy*.5+.5; gl_Position=vec4(position.xy,0.,1.); }',
    fragmentShader: `precision highp float; precision highp int; in vec2 uv0; layout(location=0) out vec4 o;\n${frag}` });
}
export function draw(renderer, mat, target, viewport) {
  const ac = renderer.autoClear; renderer.autoClear = false; mesh.material = mat; renderer.setRenderTarget(target);
  if (viewport && target) { target.viewport.set(...viewport); target.scissor.set(...viewport); target.scissorTest = true; renderer.setRenderTarget(target); }
  const sm = renderer.shadowMap.enabled; renderer.shadowMap.enabled = false; renderer.render(scene, cam); renderer.shadowMap.enabled = sm;
  if (viewport && target) { target.viewport.set(0, 0, target.width, target.height); target.scissor.set(0, 0, target.width, target.height); target.scissorTest = false; }
  renderer.autoClear = ac;
}
export const makeRT = (w, h, o = {}) => new THREE.WebGLRenderTarget(Math.max(1, w | 0), Math.max(1, h | 0), { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, stencilBuffer: false, generateMipmaps: false, ...o });
