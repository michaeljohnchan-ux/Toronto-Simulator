// The two shared vehicle materials. Per instance (BatchedMesh colour, vec4): x right doors open 0..1, y left doors open, z sign row, w lamp bits (1 head, 2 brake, 4 left, 8 right, 16 reversed cab, 32 off-duty).
import * as THREE from 'three';
export const ROWS = 64, COLS = 208, DOTS = 16;
export class Signs {
  constructor() { const c = this.c = document.createElement('canvas'); c.width = COLS; c.height = ROWS * DOTS; this.g = c.getContext('2d', { willReadFrequently: true }); this.g.fillStyle = '#000'; this.g.fillRect(0, 0, c.width, c.height); const t = this.tex = new THREE.CanvasTexture(c); t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.NearestFilter; t.flipY = false; t.generateMipmaps = true; this.map = new Map(); this.tick = 0; this.draw(0, ''); this.draw(1, ''); }
  draw(row, text) { const g = this.g, y = row * DOTS; g.fillStyle = '#000'; g.fillRect(0, y, COLS, DOTS); g.fillStyle = '#fff'; g.textBaseline = 'alphabetic'; g.textAlign = 'center'; let s = 15; do g.font = `600 ${s}px "Arial Narrow",Arial,"Liberation Sans",sans-serif`; while (g.measureText(text).width > COLS - 4 && --s > 8); g.fillText(text, COLS / 2, y + 8 + s * 0.36); const d = g.getImageData(0, y, COLS, DOTS), a = d.data; for (let i = 0; i < a.length; i += 4) { const v = a[i] > 105 ? 255 : 0; a[i] = a[i + 1] = a[i + 2] = v; } g.putImageData(d, 0, y); this.tex.needsUpdate = true; }
  row(text) { let e = this.map.get(text); this.tick++; if (e) { e.t = this.tick; return e.r; } let r = this.map.size + 2; if (r >= ROWS) { let k = null, t = 1e18; for (const [n, q] of this.map) if (q.t < t) { t = q.t; k = n; } r = this.map.get(k).r; this.map.delete(k); } this.map.set(text, { r, t: this.tick }); this.draw(r, text); return r; }
}
export function makeMaterials(ctx, signs) {
  const U = { uSign: { value: signs.tex }, uNight: ctx.env.uniforms.uNight, uTime: ctx.env.uniforms.uTime, uUnder: { value: 0 }, uCabin: { value: 1 } };
  const vert = (s) => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aMat; varying vec4 vMat; varying vec4 vInst; varying vec2 vUvT; varying vec3 vObj;')
    .replace('#include <color_vertex>', `vInst = vec4(0.);\n#ifdef USE_BATCHING_COLOR\n vInst = getBatchingColor(getIndirectIndex(gl_DrawID));\n#endif\n vColor = vec4(color.rgb, 1.); vMat = aMat; vUvT = uv; vObj = position;`)
    .replace('#include <begin_vertex>', `#include <begin_vertex>\n { float o = abs(aMat.w) > 1.5 ? vInst.y : vInst.x; if (abs(aMat.w) > .5) { float e = smoothstep(0., 1., o); transformed.z += sign(aMat.w) * e * .68; transformed.x += sign(position.x) * smoothstep(0., .18, o) * .05; } }`); };
  const solid = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 1, metalness: 1 }); solid.name = 'transit-solid';
  solid.onBeforeCompile = (s) => { Object.assign(s.uniforms, U); vert(s);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vMat; varying vec4 vInst; varying vec2 vUvT; varying vec3 vObj; uniform sampler2D uSign; uniform float uNight,uTime,uUnder,uCabin; float tH(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}\nvec3 led(vec2 uv,float row){ vec2 px=vec2(uv.x*208.,(row+1.-uv.y)*16.),f=fract(px)-.5; float w=max(fwidth(px.x),fwidth(px.y)),a=texture2D(uSign,vec2(px.x/208.,px.y/1024.)).r; float d=mix(1.-smoothstep(.3,.46,length(f)),.55,smoothstep(.35,.9,w)); return vec3(a*d); }')
      .replace('#include <color_fragment>', `diffuseColor.rgb *= vColor.rgb; float kd = floor(vMat.z + .5);
        if (kd == 6.) { vec2 q = vObj.xz * 42. + vObj.y * 31.; float n = tH(floor(q)); diffuseColor.rgb *= .72 + .5 * n; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.03,.03,.035), step(.86, tH(floor(q * .5) + 7.))); }
        if (kd == 11.) { float n = tH(floor(vUvT * 160.)); diffuseColor.rgb *= .85 + .3 * n; diffuseColor.rgb += step(.965, n) * .16; }
        if (kd == 7.) { vec2 q = vUvT; float l = smoothstep(.06, .03, abs(q.y - .42)), st = 1. - smoothstep(.0, .012, abs(fract(q.x * 14.) - .5) / 14. + abs(q.y - .42) * .12 - .010); diffuseColor.rgb = mix(vec3(.86), vec3(.62,.02,.03), l); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.95), st); float tx = step(.45, tH(vec2(floor(q.x * 180.), floor(q.y * 26.)))) * step(.58, q.y) * step(q.y, .86) * step(.25, abs(fract(q.x * 14.) - .5) * 2. < .8 ? 1. : 0.); diffuseColor.rgb *= 1. - .75 * tx; }
        if (kd == 5. || kd == 8.) diffuseColor.rgb = vec3(.012);
        if (kd == 0.) { float gr = smoothstep(1.1, .2, vObj.y) * .28; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.09,.08,.07), gr * (.6 + .4 * tH(floor(vObj.zy * 9.)))); }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(vMat.x, .04, 1.);').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vMat.y;')
      .replace('#include <emissivemap_fragment>', `int bits = int(vInst.w + .5); float on = 1. - float((bits >> 5) & 1); vec3 em = vec3(0.); float cab = uCabin * on;
        if (kd == 1. || kd == 6. || kd == 11. || kd == 7.) em = diffuseColor.rgb * vec3(1.,.95,.87) * cab * mix(.55, .34, uNight) ;
        else if (kd == 2.) em = vec3(1.,.95,.86) * cab * mix(2.2, 1.6, uNight);
        else if (kd == 3.) em = ((bits & 1) == 1 ? vec3(1.,.96,.88) * mix(5., 7., uNight) : vec3(0.));
        else if (kd == 4.) em = vec3(1.,.03,.02) * (((bits >> 1) & 1) == 1 ? 3.2 : mix(.25, .9, uNight)) * float(bits & 1);
        else if (kd == 9. || kd == 10.) em = vec3(1.,.42,.02) * 3. * float((bits >> (kd == 9. ? 2 : 3)) & 1) * step(.5, fract(uTime * 1.3));
        else if (kd == 5.) em = led(vUvT, vInst.z).rrr * vec3(1.,.52,.10) * mix(3.2, 1.7, uNight) * on; else if (kd == 8.) em = led(vUvT, 0.).rrr * vec3(1.,.5,.08) * 1.6;
        totalEmissiveRadiance += em;`)
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n if (kd == 1. || kd == 6. || kd == 11. || kd == 7. || kd == 2.) { reflectedLight.directDiffuse *= .25; reflectedLight.indirectDiffuse *= .35; reflectedLight.directSpecular *= .2; reflectedLight.indirectSpecular *= .3; } if (uUnder > .5) { reflectedLight.directDiffuse *= 0.; reflectedLight.directSpecular *= 0.; reflectedLight.indirectDiffuse = diffuseColor.rgb * .35; }'); };
  solid.customProgramCacheKey = () => 'transit-solid-3'; ctx.materials.register(solid);
  const glass = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.05, metalness: 0, transparent: true, opacity: 0.42, depthWrite: false, side: THREE.DoubleSide }); glass.name = 'transit-glass';
  glass.onBeforeCompile = (s) => { Object.assign(s.uniforms, U); vert(s); s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', 'diffuseColor.rgb *= vColor.rgb; if (!gl_FrontFacing) diffuseColor.a = .1;'); }; glass.customProgramCacheKey = () => 'transit-glass-3'; ctx.materials.register(glass, { snow: false });
  return { solid, glass, U };
}
