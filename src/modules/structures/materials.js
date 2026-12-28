import * as THREE from 'three';
const NOISE = `
float stH(vec2 p){ p=fract(p*vec2(.1031,.1030)); p+=dot(p,p.yx+33.33); return fract((p.x+p.y)*p.x*7.13); }
float stN(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(stH(i),stH(i+vec2(1,0)),f.x),mix(stH(i+vec2(0,1)),stH(i+vec2(1,1)),f.x),f.y); }
float stF(vec2 p){ return stN(p)*.55+stN(p*2.13+7.)*.3+stN(p*4.7+3.)*.15; }`;
const scaleUV = (s, k) => s.vertexShader = s.vertexShader.replace('#include <uv_vertex>', `#include <uv_vertex>\n#ifdef USE_MAP\nvMapUv*=${k};\n#endif\n#ifdef USE_NORMALMAP\nvNormalMapUv*=${k};\n#endif\n#ifdef USE_ROUGHNESSMAP\nvRoughnessMapUv*=${k};\n#endif\n#ifdef USE_METALNESSMAP\nvMetalnessMapUv*=${k};\n#endif\n#ifdef USE_AOMAP\nvAoMapUv*=${k};\n#endif\nvStUv=uv; vStY=abs(normal.y);`).replace('#include <common>', '#include <common>\nvarying vec2 vStUv; varying float vStY;');
const head = (s) => s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vStUv; varying float vStY;' + NOISE);
export function materials(ctx) {
  if (ctx.area?.simple) { const flat = (color, o) => ctx.materials.register(new THREE.MeshStandardMaterial({ color, roughness: .9, side: THREE.DoubleSide, ...o })); return { conc: flat(0xb5b1a8), road: flat(0x5c6064), ball: flat(0x8f8a80), plain: flat(0x9a9c9c), far: flat(0xb5b1a8) }; }
  const std = (name, o) => { const p = ctx.assets.pbr(name); delete p.metalnessMap; p.metalness = 0; return new THREE.MeshStandardMaterial({ ...p, vertexColors: true, side: THREE.DoubleSide, ...o }); }, M = {};
  // grey, stained, spalled concrete
  const c = M.conc = std('concrete', { roughness: 1 }); c.onBeforeCompile = (s) => { scaleUV(s, .25); head(s); s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', `
    { float g=dot(diffuseColor.rgb,vec3(.33)); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(g)*vec3(1.03,1.,.95),.6)*vColor.rgb; vec2 u=vStUv; float w=1.-vStY;
      float streak=stF(vec2(u.x*1.9,u.y*.16)), big=stF(u*.13+11.), sp=stF(u*vec2(1.3,1.1)+31.)*.75+stF(u*.21+5.)*.25;
      diffuseColor.rgb*=mix(1.,.78+.30*smoothstep(.2,.8,streak),w*.8)*(.84+.3*big);
      float sm=smoothstep(.61,.70,sp); diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(.74,.65,.55),sm*.6); }`); }; c.customProgramCacheKey = () => 'st-conc';
  const r = M.road = std('asphalt_worn', { roughness: 1 }); r.onBeforeCompile = (s) => { scaleUV(s, .3333); head(s); s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', `
    { float g=dot(diffuseColor.rgb,vec3(.33)); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(g),.6); float b=stF(vStUv*.09), k=stF(vStUv*vec2(.5,.6)+9.); diffuseColor.rgb*=(.82+.3*b)*(1.-.18*smoothstep(.62,.66,k)); }`); }; r.customProgramCacheKey = () => 'st-road';
  const b = M.ball = std('ballast', { roughness: 1 }); b.onBeforeCompile = (s) => { scaleUV(s, .5); head(s); s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', `
    { diffuseColor.rgb*=vColor.rgb*vec3(.60,.57,.54); float x=abs(vStUv.x), v=vStUv.y/.61, f=fwidth(v), id=floor(v), q=fract(v), on=smoothstep(1.32,1.28,x);
      float tie=smoothstep(.0,.04+f,q)*smoothstep(.40+f,.36,q), h=stH(vec2(id,3.)); float fade=smoothstep(.9,.25,f); tie=mix(.38,tie,fade)*on;
      vec3 wood=mix(vec3(.115,.09,.07),vec3(.2,.17,.14),h)*(.7+.6*stN(vec2(vStUv.x*3.,vStUv.y*40.))), conc=vec3(.25,.24,.225)*(.8+.4*h)*(.75+.5*stN(vStUv*vec2(2.,9.))); float cr=step(.5,stN(vec2(floor(vStUv.y/160.),1.)));
      float d=stF(vStUv*vec2(.8,.12)); diffuseColor.rgb*=mix(vec3(1.),vec3(.72,.60,.50),smoothstep(1.7,.4,x)*(.35+.5*d))*(.8+.35*stF(vStUv*.3));
      diffuseColor.rgb=mix(diffuseColor.rgb,mix(wood,conc,cr),tie*.93);
      float rl=smoothstep(.05+fwidth(x),.03,abs(x-.754))*(1.-smoothstep(.02,.3,fwidth(x))*.6); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.30,.29,.28),rl*step(x,1.3)*.8); }`); }; b.customProgramCacheKey = () => 'st-ball';
  // painted metal, paint, timber: colour from the vertex, alpha = metalness (1 = lamp lens, glows at night)
  const p = M.plain = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .62, side: THREE.DoubleSide }); p.onBeforeCompile = (s) => { s.uniforms.uNight = ctx.env.uniforms.uNight; s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uNight;').replace('#include <color_fragment>', 'diffuseColor.rgb*=vColor.rgb; float stA=vColor.a;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor=stA<.9?stA*1.4:0.;').replace('#include <roughnessmap_fragment>', 'float roughnessFactor=stA>.45&&stA<.9?.28:roughness;').replace('#include <emissivemap_fragment>', 'if(stA>.9) totalEmissiveRadiance+=vColor.rgb*((stA>.98?uNight:.55)*14.);'); }; p.customProgramCacheKey = () => 'st-plain';
  const f = M.far = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .9, side: THREE.DoubleSide }); f.onBeforeCompile = () => { }; f.customProgramCacheKey = () => 'st-far';
  for (const k in M) ctx.materials.register(M[k], k === 'ball' ? { snow: .6 } : k === 'road' ? { snow: .25 } : {});
  return M;
}
/** green Ontario guide signs: one canvas per tile */
export function signTexture(ctx, signs) {
  const W = 512, H = 256, cols = signs.length > 6 ? 2 : 1, rows = Math.ceil(signs.length / cols), c = document.createElement('canvas'); c.width = W * cols; c.height = H * rows; const g = c.getContext('2d');
  signs.forEach(([kd, ref, lab], i) => {
    const x = (i % cols) * W, y = Math.floor(i / cols) * H; g.save(); g.translate(x, y); g.fillStyle = '#00573a'; g.fillRect(0, 0, W, H); g.strokeStyle = '#f4f4ee'; g.lineWidth = 6; g.beginPath(); g.roundRect(9, 9, W - 18, H - 18, 18); g.stroke(); g.fillStyle = '#f6f6f0'; g.textBaseline = 'middle';
    const L = [...ref, ...lab].slice(0, 2), arrow = 84, fs = L.length > 1 ? 62 : 74; L.forEach((t, j) => { let s = fs; g.font = `600 ${s}px "Overpass","Highway Gothic","DIN Alternate",Arial,sans-serif`; while (g.measureText(t).width > W - 56 - arrow && s > 24) { s -= 2; g.font = `600 ${s}px "Overpass","Highway Gothic","DIN Alternate",Arial,sans-serif`; } g.fillText(t, 30, H / 2 + (L.length > 1 ? (j ? 46 : -42) : kd ? -20 : 0)); });
    if (kd && L.length < 2) { g.font = '600 44px Arial,sans-serif'; g.fillText('300 m', 30, H - 62); }
    g.translate(W - 66, H / 2); g.rotate(Math.PI / 4); g.lineWidth = 15; g.lineCap = 'square'; g.strokeStyle = '#f6f6f0'; g.beginPath(); g.moveTo(0, 48); g.lineTo(0, -40); g.moveTo(-28, -12); g.lineTo(0, -42); g.lineTo(28, -12); g.stroke(); g.restore();
  });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return { t, cols, rows };
}
