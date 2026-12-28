/* Upper shaft (main roof to SkyPod), SkyPod, antenna mast.
   Heights and radii read off the photos through their solved cameras (four directions agree within about 1 m): shaft a regular hexagon, 4.95 m to a face at the roof and 4.85 under the SkyPod; SkyPod rim r 8.18 at y 446;
   mast steps at y 491, 508.5, 528-532 (hardly a step, a dark band) and 545, radii 4.02 / 2.65 / 1.25 / 1.12, a thin dark tip with the lamps to 556.
   Two draws: the concrete, and everything else in one material whose paint (colour, roughness, metal, kind of detail) sits in the vertices; plus one draw of small parts near by. */
import * as LIGHTS from './lights.js';
export const Y = 450;
const FOOT = 363.5, SOFFIT = 442.9, apothem = (y) => 4.95 - .1 * (y - 365) / 78, S60 = Math.tan(Math.PI / 6), TAU = Math.PI * 2;
// paint: colour (linear), roughness, metalness, kind: 0 plain, 1 mast shell, 2 SkyPod soffit, 3 SkyPod glass, 4 red lamp, 5 white lamp, 6 tip lattice, 7 pale panels at the foot, 8 dark steel of the mast joints
const PAINT = {
  shell: [.425, .455, .482, .6, 0, 1], joint: [.100, .101, .102, .75, 0, 8], band: [.100, .097, .096, .75, 0, 8], soffit: [.078, .069, .060, .9, 0, 2], glass: [.020, .020, .021, .3, 0, 3], fin: [.058, .053, .048, .8, 0, 10], lip: [.46, .47, .475, .5, 0, 0], roof: [.40, .405, .39, .8, 0, 0], parapet: [.31, .32, .325, .6, 0, 9],
  steel: [.30, .31, .315, .45, .5, 0], dark: [.035, .036, .04, .6, .2, 0], white: [.66, .665, .65, .5, 0, 0], red: [.17, .012, .01, .35, 0, 4], strobe: [.17, .175, .18, .35, 0, 5], tip: [.095, .078, .084, .55, .2, 6], panel: [.50, .50, .465, .6, 0, 7], opening: [.02, .02, .022, .85, 0, 0],
};
const FALLBACK = 'uniform float uNight; vec3 cnLed(float y,float a){return vec3(1.,.09,.06);}';

function material({ ctx, THREE, led }) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .6, vertexColors: true }), glsl = LIGHTS.GLSL_LED || FALLBACK;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, led.U);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aP; varying vec3 vO,vP,vN0;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvO=position;vP=aP;vN0=normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vO,vP,vN0;
${glsl}
float upH(vec2 p){p=fract(p*vec2(.1031,.1030));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x);}
float upN(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(upH(i),upH(i+vec2(1,0)),f.x),mix(upH(i+vec2(0,1)),upH(i+vec2(1,1)),f.x),f.y);}
float upLine(float d,float w,float f){return smoothstep(w+f,w*.4,d)*min(1.,w*1.6/max(f,1e-4));}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
float kd=floor(vP.z+.5),r0=length(vO.xz),a0=atan(vO.z,vO.x),gl=0.;vec2 fa=vec2(min(fwidth(a0),fwidth(fract(a0/6.2831853+.5)*6.2831853))*r0,fwidth(vO.y));
if(kd==1.){ // shell of the mast: rings of panels 3.35 m high, each a little different, joints between them, dirt running down from the joints and the dark collars
 float h=(vO.y-451.)/3.35,ih=floor(h),fh=fract(h),n=r0>3.?8.:(r0>2.?6.:4.),u=a0/6.2831853*n+.5*mod(ih,2.),iu=floor(u),near=1.-smoothstep(.012,.035,fa.x);
 float seam=upLine(min(fh,1.-fh)*3.35,.05,fa.y),vert=upLine(abs(fract(u+.5)-.5)/n*6.2831853*r0,.03,fa.x);
 float top=r0>3.?491.:(r0>2.?508.5:(r0>1.2?528.:545.2));
 diffuseColor.rgb*=1.+.075*(upH(vec2(ih,3.))-.5)+.05*(upH(vec2(iu,ih))-.5)*near;
 float run=upN(vec2(a0*r0*2.1,vO.y*.11))*.6+upN(vec2(a0*r0*5.3+7.,vO.y*.05))*.4;
 diffuseColor.rgb*=1.-.20*smoothstep(.45,.9,run)*(.35+.65*smoothstep(9.,0.,top-vO.y));
 diffuseColor.rgb*=mix(vec3(1.),vec3(.95,.93,.87),upN(vec2(a0*2.+3.,vO.y*.07)));
 diffuseColor.rgb*=1.-.17*seam-.10*vert*near;}
else if(kd==2.){float u=a0/6.2831853*24.;float rib=upLine(abs(fract(u)-.5)/24.*6.2831853*r0,.07,fa.x);diffuseColor.rgb*=.86+.28*upN(vO.xz*1.3);diffuseColor.rgb*=1.+.22*rib;diffuseColor.rgb*=mix(.45,1.,smoothstep(4.7,6.1,r0));}
else if(kd==3.){float u=a0/6.2831853*36.;gl=1.;diffuseColor.rgb*=.75+.6*upH(vec2(floor(u),5.));}
else if(kd==7.){float l=dot(vO.xz,vec2(-vN0.z,vN0.x));float s=upLine(abs(fract(l/1.05+.5)-.5)*1.05,.035,fwidth(l));diffuseColor.rgb*=(1.-.35*s)*(.9+.2*upN(vec2(l*1.4,vO.y*.4)));}
else if(kd==9.){float u=a0/6.2831853*30.;diffuseColor.rgb*=1.-.35*upLine(abs(fract(u)-.5)/30.*6.2831853*r0,.04,fa.x);diffuseColor.rgb*=1.-.30*smoothstep(.4,.95,upN(vec2(a0*24.,vO.y*.55)))*smoothstep(446.7,448.3,vO.y)-.12*upN(vec2(a0*5.,vO.y));}
else if(kd==0.&&vP.y<.05){diffuseColor.rgb*=1.-.34*smoothstep(.42,.95,upN(vec2(a0*r0*3.1,vO.y*.7))*.65+upN(vec2(a0*r0*.9,vO.y*.3+5.))*.45);}
else if(kd==8.){diffuseColor.rgb*=.8+.5*upN(vec2(a0*r0*1.6,vO.y*.8));}
else if(kd==6.){float b=abs(fract(vO.y/.82)-.5)*.82;diffuseColor.rgb*=1.+.7*upLine(b,.05,fa.y);}`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=vP.x;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor=vP.y;')
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nif(kd==3.||kd==2.||kd==10.){float q=kd==3.?.32:.1;reflectedLight.indirectSpecular*=q;reflectedLight.directSpecular*=q;}')     // the slanted panes look down at the city, not at the sky
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
if(uNight>.003){ // floods on the roof, on the SkyPod and on each step shine up; every step fades towards its top. The tip burns red, with a white lamp on it
 float y=vO.y,g=0.;vec3 led=cnLed(max(y,366.),a0);
 if(y<440.)g=.75*exp(-max(y-366.,0.)/60.);
 else if(y<448.4)g=.55;
 else if(y<491.)g=.13+.12*exp(-(y-449.)/18.)+.6*pow(.5+.5*cos(a0*3.-2.36),5.)*smoothstep(449.,461.,y)*exp(-max(y-461.,0.)/11.);
 else if(y<508.5)g=.15+.7*exp(-(y-494.8)/3.5)*(.6+.4*cos(a0*4.));
 else if(y<528.)g=1.15*exp(-(y-511.9)/4.);
 if(kd==8.)g=min(g,1.)*.12;
 if(kd==0.&&vP.y>.15)g*=.4;
 totalEmissiveRadiance+=(kd==2.||kd==3.||kd==10.?vec3(kd==3.?.29:.36)*smoothstep(3.6,6.2,r0):diffuseColor.rgb)*(led*g*(kd==1.?2.5:1.9)+vec3(.085,.07,.072))*uNight; // the floods under the SkyPod are close to it: its dark underside glows evenly
 if(kd==3.)totalEmissiveRadiance+=uNight*(vec3(.9,.6,.36)*.025*step(.8,upH(vec2(floor(a0/6.2831853*36.),2.))));
 if(kd==6.)totalEmissiveRadiance+=uNight*vec3(1.,.035,.05)*(.35+.9*smoothstep(553.5,546.5,y))*(.65+.35*upN(vec2(a0*2.,y*2.)));
}
if(kd==4.)totalEmissiveRadiance+=vec3(1.,.03,.02)*(.02+3.*uNight);
if(kd==5.)totalEmissiveRadiance+=vec3(1.,.95,.97)*4.5*uNight;`);
  };
  m.customProgramCacheKey = () => 'cn-upper2' + (LIGHTS.GLSL_LED ? 'l' : ''); return ctx.materials.register(m);
}

/** surface of revolution, profile [[r, y], ...] from below to the top (outside to the left of the way): edges sharper than 35 degrees stay hard */
function rev(b, k, P, seg, a0 = 0, a1 = TAU) {
  const g = b._g(k), N = P.slice(1).map((q, i) => { const dr = q[0] - P[i][0], dy = q[1] - P[i][1], l = Math.hypot(dr, dy) || 1; return [dy / l, -dr / l]; });
  for (let i = 0; i + 1 < P.length; i++) {
    const m = N[i], soft = (q) => q && q[0] * m[0] + q[1] * m[1] > .82 ? [q[0] + m[0], q[1] + m[1]] : m, nA = soft(N[i - 1]), nB = soft(N[i + 1]), A = P[i], B = P[i + 1]; let p = null;
    for (let s = 0; s <= seg; s++) { const t = a0 + (a1 - a0) * s / seg, c = Math.cos(t), q = Math.sin(t), v = [b._v(g, A[0] * c, A[1], A[0] * q, nA[0] * c, nA[1], nA[0] * q, 0, 0), b._v(g, B[0] * c, B[1], B[0] * q, nB[0] * c, nB[1], nB[0] * q, 0, 0)]; if (p) g.i.push(v[0], p[0], p[1], v[0], p[1], v[1]); p = v; }
  }
}
/** thin ring (rail) of square section */
const ring = (b, k, r, y, t, seg) => rev(b, k, [[r - t, y - t], [r + t, y - t], [r + t, y + t], [r - t, y + t], [r - t, y - t]], seg);
/** frame at angle a, radius r, height y: local z outwards, x sideways */
const out = (b, a, r, y, fn) => b.at(Math.cos(a) * r, y, Math.sin(a) * r, Math.PI / 2 - a, 1, fn);
const around = (n, fn, a0 = 0) => { for (let i = 0; i < n; i++) fn(a0 + i / n * TAU, i); };

function bake(b, THREE, mat, name, cast) {      // all paints into one mesh
  const p = [], n = [], c = [], a = [], ix = [];
  for (const [k, g] of b.b) { const q = PAINT[k], o = p.length / 3, m = g.p.length / 3; for (const v of g.p) p.push(v); for (const v of g.n) n.push(v); for (let i = 0; i < m; i++) { c.push(q[0], q[1], q[2]); a.push(q[3], q[4], q[5]); } for (const i of g.i) ix.push(o + i); }
  const geo = new THREE.BufferGeometry(), F = THREE.Float32BufferAttribute; geo.setAttribute('position', new F(p, 3)); geo.setAttribute('normal', new F(n, 3)); geo.setAttribute('color', new F(c, 3)); geo.setAttribute('aP', new F(a, 3)); geo.setIndex(ix);
  const mesh = new THREE.Mesh(geo, mat); mesh.name = name; mesh.castShadow = cast; mesh.receiveShadow = true; return mesh;
}

const COLLAR = [[4.02, 2.62, 491, 1.9, 2, .62, .03], [2.66, 1.27, 508.5, 1.8, 1.7, .45, .06]];    // [radius below, radius above, y, height of the dark band, of the dark shoulder above it, how far that stands off the next section, lip]
const HEX = (y, LEG) => { // outline with bevelled corners; the face over the third leg has a shallow channel for ladder and cables
  const A = apothem(y), w = A * S60 - .2, P = [];
  for (let i = 0; i < 6; i++) { const d = LEG[0] + i * TAU / 6, c = Math.cos(d), s = Math.sin(d), e = (r, l) => P.push([c * r - s * l, s * r + c * l]); e(A, -w); if (i === 4) { e(A, -.95); e(A - .4, -.85); e(A - .4, .85); e(A, .95); } e(A, w); }
  return P;
};

export function build(kit) {
  const { MeshBuilder, THREE, M, mats } = kit, mat = material(kit), all = new THREE.Group(), LEG = M.LEG;
  const cb = new MeshBuilder(); cb.prism('concrete', HEX(FOOT, LEG), FOOT, SOFFIT + .1, { topPoly: HEX(SOFFIT + .1, LEG), cap: false }); all.add(cb.build({ concrete: mats.concrete }));

  // ---- SkyPod
  const b = new MeshBuilder(), S = 64;
  rev(b, 'soffit', [[4.2, SOFFIT], [6.4, SOFFIT], [6.95, 443.5]], S); rev(b, 'glass', [[6.9, 443.5], [7.72, 445.75]], S); rev(b, 'lip', [[7.72, 445.75], [8.13, 445.8], [8.18, 446], [8.15, 446.25], [7.93, 446.3]], S);
  rev(b, 'dark', [[7.83, 446.3], [7.83, 446.8]], S); rev(b, 'parapet', [[7.83, 446.8], [8.04, 446.85], [8.02, 448.2], [7.93, 448.35], [7.72, 448.35]], S); rev(b, 'roof', [[7.72, 448.35], [7.3, 448.5], [4.85, 449.6]], S);
  rev(b, 'white', [[4.85, 449.6], [4.8, 450.6], [4.42, 450.7]], 40); rev(b, 'joint', [[4.42, 450.7], [4.42, 451], [4.2, 451.05], [4.06, 451.5]], 40);
  around(36, a => { b.at(0, 0, 0, Math.PI / 2 - a, 1, () => { const w = .11, q = [[6.9, 443.45], [7.74, 445.75], [7.93, 445.75], [7.05, 443.42]]; for (const s of [-1, 1]) { const f = q.map(([r, y]) => [s * w, y, r]); b.quad('fin', ...(s > 0 ? f.reverse() : f)); } b.quad('fin', [-w, q[3][1], q[3][0]], [w, q[3][1], q[3][0]], [w, q[2][1], q[2][0]], [-w, q[2][1], q[2][0]]); }); });     // ribs between the slanted windows

  // ---- mast
  rev(b, 'shell', [[3.97, 451.3], [4.02, 491]], 40); rev(b, 'shell', [[2.62, 494.8], [2.66, 508.5]], 32); rev(b, 'shell', [[1.27, 511.9], [1.24, 528]], 24); rev(b, 'shell', [[1.13, 531.8], [1.12, 545.2]], 20);
  for (const [r, q, y, h, t, e, o] of COLLAR) { rev(b, 'joint', [[r, y - .02], [r + o, y], [r + o, y + h], [r - .06, y + h + .04], [q + e, y + h + t], [q, y + h + t + .15]], r > 3 ? 40 : 32); }
  rev(b, 'band', [[1.24, 528], [1.29, 528.05], [1.29, 528.45], [1.24, 528.5], [1.22, 531.2], [1.29, 531.3], [1.29, 531.65], [1.13, 531.8]], 24);
  rev(b, 'joint', [[1.12, 545.2], [1.3, 545.3], [1.3, 546.1], [.95, 546.2], [.66, 546.9]], 20);
  // the tip: slim dark aerial with rings, a small platform, the lamp on it
  rev(b, 'tip', [[.62, 546.8], [.58, 553.6]], 12); rev(b, 'joint', [[.58, 553.6], [.88, 553.75], [.88, 554.2], [.45, 554.25]], 14); rev(b, 'strobe', [[.62, 554.25], [.72, 554.6], [.68, 555.3], [.4, 555.75], [0, 555.9]], 12); b.cyl('steel', 0, 555.8, 0, .05, .02, .8, 5, { cap: false });
  around(6, a => out(b, a, .82, 554.2, () => b.box('joint', 0, 0, 0, .06, 1.2, .06)));

  // ---- foot of the shaft: pale panels on the south-west face with a dark gap below, box and dish on the north face
  const fa = (i) => LEG[0] + i * TAU / 6;
  for (const [i, l, w] of [[1, 0, 6.3], [0, -1.05, 4.2], [2, .8, 4.7]]) out(b, fa(i), apothem(380), 0, () => { b.box('dark', l, 376.4, .14, w - .3, 2.2, .28); b.box('panel', l, 378.6, .25, w, 6, .5, 0, { bottom: 'dark' }); });
  out(b, fa(2), apothem(386), 0, () => { b.box('steel', -1.6, 384.7, .55, 1.7, .1, 1.1); b.box('joint', -1.55, 384.8, .55, .9, 1.7, .75); b.box('steel', -1.55, 386.5, .55, 1.05, .08, .9); b.box('steel', -2.3, 384.8, .3, .08, 3.4, .08); });
  out(b, fa(3), apothem(388), 0, () => { const drum = (l, y, R, d, k) => { b.add(k, new THREE.CylinderGeometry(R, R, d, 20, 1, true), new THREE.Matrix4().makeRotationX(Math.PI / 2).setPosition(l, y, .55 + d / 2)); b.add(k === 'dark' ? 'joint' : 'panel', new THREE.SphereGeometry(R * 1.6, 20, 3, 0, TAU, 0, Math.asin(1 / 1.6)), new THREE.Matrix4().makeRotationX(Math.PI / 2).setPosition(l, y, .55 + d - R * 1.6 * Math.cos(Math.asin(1 / 1.6)))); };      // two drum aerials on a rack
    drum(.9, 386.6, 1.3, .9, 'dark'); drum(1.0, 389.6, .95, .8, 'white'); for (const l of [.35, 1.5]) b.box('steel', l, 384.9, .4, .14, 6.2, .14); for (const y of [385.6, 388.2, 390.5]) b.box('steel', .92, y, .2, 1.5, .12, .4); });
  // aviation lamps on the SkyPod's edge
  around(3, a => out(b, a, 7.4, 448.4, () => { b.box('steel', 0, 0, 0, .1, 1.15, .1); b.box('red', 0, 1.15, 0, .2, .3, .2); b.box('dark', 0, 1.45, 0, .26, .06, .26); }), LEG[0] + .5);
  // rail round the roof, never quite even: posts pushed about, a few lengths of screen, and what has been bolted to it over the years. Seen against the sky from below, so it stays at every distance
  const H = (i, k) => { const v = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453; return v - Math.floor(v); };
  around(34, (a, i) => out(b, a + (H(i, 1) - .5) * .07, 7.85, 448.2, () => { b.box('joint', 0, 0, 0, .08, 1.05 + .35 * H(i, 2) * H(i, 3), .08); }));
  for (const [y, t] of [[448.75, .028], [449.25, .04]]) ring(b, 'joint', 7.85, y, t, 56);
  for (const [a0, a1, h] of [[.55, .95, .85], [2.35, 2.6, .95], [3.3, 3.85, .7], [5.0, 5.2, .95]]) rev(b, 'joint', [[7.9, 448.35], [7.9, 448.35 + h]], 5, a0, a1);
  for (const [a, w, h, d, k, up] of [[.2, .9, .7, .5, 'steel', 0], [.68, .5, 1.5, .5, 'dark', 0], [1.0, 1.3, .5, .6, 'roof', 0], [1.42, .4, 1.1, .4, 'joint', .2], [2.1, .7, .9, .5, 'steel', 0], [2.75, .35, 1.7, .35, 'dark', 0], [3.1, 1.1, .6, .6, 'joint', 0], [3.62, .5, 1.2, .45, 'roof', .1], [4.25, .8, .8, .5, 'dark', 0], [4.7, .4, 1.4, .4, 'steel', 0], [5.45, 1.2, .55, .6, 'steel', 0], [5.95, .5, 1.15, .5, 'joint', 0]]) out(b, a, 7.45, 448.35 + up, () => b.box(k, 0, 0, 0, w, h, d));
  for (const [a, r, h, w] of [[.3, 7.8, 3.1, .05], [.82, 7.9, 1.9, .08], [1.25, 7.3, 2.6, .07], [2.45, 7.85, 2.2, .06], [2.6, 7.4, 3.8, .05], [3.45, 7.9, 1.8, .1], [3.9, 7.3, 2.4, .08], [5.1, 7.8, 3.0, .05], [5.6, 7.4, 1.9, .1]]) out(b, a, r, 448.3, () => { b.cyl('steel', 0, 0, 0, w, w * .7, h, 5, { cap: false }); });
  for (const [a, y, w, h, k] of [[.95, 456.3, 1.0, 1.1, 'dark'], [-.32, 455.6, .8, 1.3, 'joint'], [.42, 454.6, .4, .7, 'steel'], [2.2, 455, .9, 1.2, 'joint'], [3.6, 454.2, .7, 1.6, 'dark'], [4.9, 455.6, .9, .8, 'joint']]) out(b, a, 4.05, y, () => { b.box(k, 0, 0, .22, w, h, .5, 0, { bottom: true }); for (const l of [-.28, .28]) b.box('steel', l * w, 451.2 - y, .1, .09, y - 451.2, .09); });      // cabinets on the foot of the mast
  for (const [a, R] of [[1.75, .42], [4.05, .5], [5.75, .36]]) out(b, a, 7.95, 449.35, () => b.add('panel', new THREE.CylinderGeometry(R, R * .8, .3, 10), new THREE.Matrix4().makeRotationX(Math.PI / 2)));
  all.add(bake(b, THREE, mat, 'upper-paint', true));

  // ---- small parts, near by only
  const d = new MeshBuilder();
  { const a = fa(4), A = (y) => apothem(y) - .4; // ladder and cables in the channel
    const c = Math.cos(a), s = Math.sin(a), at = (l, o, y) => [c * (A(y) + o) + s * l, y, s * (A(y) + o) - c * l];
    for (const l of [-.24, .24]) d.beam('steel', at(l, .17, 366), at(l, .17, 442.8), .05, .07); for (let y = 366; y < 442.6; y += .34) d.quad('steel', at(-.24, .19, y), at(.24, .19, y), at(.24, .19, y + .045), at(-.24, .19, y + .045));
    for (const [l, w] of [[-.66, .13], [-.5, .08], [.6, .1]]) d.beam('dark', at(l, .1, 366), at(l, .1, 442.8), w, w); for (let y = 367; y < 442; y += 3) out(d, a, A(y), y, () => { d.box('steel', 0, 0, .06, 1.6, .07, .06); }); }
  for (const [i, l, ys] of [[2, 1.1, [372, 396.5, 421]], [5, -1.2, [384, 408.5, 433]], [0, .9, [390, 414.5]]]) for (const y of ys) out(d, fa(i), apothem(y), y, () => { d.box('steel', 0 + l, 0, .03, .95, 1.35, .1); d.box('opening', l, .1, .05, .75, 1.15, .1); d.box('steel', l, 1.35, .14, 1.1, .06, .3); });   // small openings with a hood
  for (const [i, l] of [[3, -1.7], [1, 2.1]]) for (let y = 366; y < 442; y += 25.4) { const e = Math.min(y + 25.4, 442.8), c = Math.cos(fa(i)), s = Math.sin(fa(i)), p = (q) => [c * (apothem(q) + .06) + s * l, q, s * (apothem(q) + .06) - c * l]; if (i === 1 && y < 380) continue; d.beam('dark', p(y), p(e), .07, .07); }
  // rail, floods, aerials on the SkyPod
  around(12, a => out(d, a, 5.35, 449.25, () => { d.box('dark', 0, 0, 0, .5, .28, .36); d.box('steel', 0, .28, 0, .42, .3, .2); }), .13);
  around(6, a => out(d, a, apothem(442) / Math.cos(Math.PI / 6) - .08, 441.7, () => { d.box('dark', 0, 0, .2, .4, .5, .4); }), fa(0) + TAU / 12);
  for (const [a, r] of [[.75, 6.2], [4.4, 6.3]]) out(d, a, r, 449, () => { d.beam('steel', [0, 0, 0], [0, 1.2, 0], .1); d.add('white', new THREE.SphereGeometry(.55, 12, 5, 0, TAU, 0, 1.1), new THREE.Matrix4().makeRotationX(-Math.PI / 2).setPosition(0, 1.2, .5)); });
  out(d, 2.0, 5.5, 449.1, () => d.box('roof', 0, 0, 0, 1.3, 1.1, .9)); out(d, .9, 4.45, 450.2, () => { d.box('dark', 0, 0, .1, .9, 1.9, .3); });
  // gussets round the foot of the mast, bolts and brackets at the joints, a cable up the shell, climbing irons on the thin sections
  around(16, a => out(d, a, 4.0, 451, () => { d.box('steel', 0, 0, .12, .06, .7, .26); }));
  for (const [r, , y, h, , , o] of COLLAR) { const n = r > 3 ? 28 : 20; around(n, a => out(d, a, r + o, y, () => { d.box('steel', 0, .22, .03, .09, .09, .08); d.box('steel', 0, h - .3, .03, .09, .09, .08); })); around(n / 2, a => out(d, a, r, y - .55, () => d.box('joint', 0, 0, .06, .07, .55, .14)), .1); around(8, a => out(d, a, r - .25, y + h, () => { d.box('dark', 0, 0, 0, .3, .32, .24); }), .2); }
  for (const [a, r0, r1, y0, y1] of [[.9, 3.97, 4.02, 451, 491], [1.0, 3.97, 4.02, 451, 491], [.95, 2.62, 2.66, 494.8, 508.5], [.95, 1.27, 1.24, 511.9, 528], [.95, 1.13, 1.12, 531.8, 545.2]]) { const c = Math.cos(a), s = Math.sin(a), w = r0 > 2 ? .09 : .06; d.beam('steel', [c * (r0 + w / 2), y0, s * (r0 + w / 2)], [c * (r1 + w / 2), y1, s * (r1 + w / 2)], w); }
  for (const [y0, y1, r] of [[512.4, 527.8, 1.25], [532.2, 545, 1.13]]) for (let y = y0, i = 0; y < y1; y += .42, i++) out(d, .55 + (i & 1) * .22, r, y, () => d.box('steel', 0, 0, .07, .05, .04, .16));
  for (const y of [519.6, 538.4]) { ring(d, 'joint', 1.27, y, .05, 20); around(4, a => out(d, a, 1.3, y - .3, () => d.box('steel', 0, 0, .2, .07, .6, .36)), .4); }
  around(3, a => { out(d, a, .85, 546.2, () => { d.box('red', 0, .1, .1, .2, .3, .2); }); out(d, a, .8, 547, () => { d.box('joint', 0, 0, 0, .07, 6.6, .07); for (const y of [.6, 2.4, 4.2, 6]) d.box('joint', 0, y, -.12, .05, .05, .24); }); }); ring(d, 'joint', .82, 555.3, .03, 16);
  const near = bake(d, THREE, mat, 'upper-small', false);
  return { always: all, near };
}
