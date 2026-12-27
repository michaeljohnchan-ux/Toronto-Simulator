// Rogers Centre. Shape measured from the 1 m lidar in the roof's own frame: u = across the arches, v = along the travel direction (+v = toward the lake),
// origin (-171,111), turned 17.9 degrees. Four panels: fixed north quarter dome (R 88), two sliding arches (v -46..4 and 4..57), south quarter dome (R 108) that rotates 180 degrees.
import * as THREE from 'three';
import { rev, circle, LedShow, patched } from './_cnprecinct_lib.js';
const CX = -171, CZ = 111, ROT = 0.3122, C = Math.cos(ROT), S = Math.sin(ROT), W = (u, v) => [CX + C * u + S * v, CZ - S * u + C * v];
const OUT = [[111, -100], [111, 67], [89, 66], [80, 77], [71, 86], [60, 95], [48, 101], [35, 107], [22, 110], [8, 111.5], [-6, 111.5], [-20, 110], [-33, 106], [-46, 101], [-58, 94], [-69, 85], [-78, 76], [-87, 64], [-106, 64], [-106, -98], [-83, -99], [-84, -84], [-80, -84], [-73, -91], [-66, -96], [-62, -92], [-56, -96], [-47, -97], [-34, -102], [-19, -102], [-9, -103], [2, -104], [14, -103], [23, -102], [32, -99], [43, -98], [52, -96], [61, -95], [70, -96], [81, -88], [88, -90], [88, -97], [99, -100]];
const HOTEL = [[-46, -92], [-42, -84], [-29, -87], [-17, -90], [-4, -92], [9, -92], [21, -90], [34, -86], [46, -81], [51, -92], [43, -96], [32, -99], [23, -102], [14, -103], [2, -104], [-9, -103], [-19, -102], [-32, -98], [-46, -92]].slice(0, -1);
const lut = (T) => (x) => { if (x <= T[0][0]) return T[0][1]; for (let i = 1; i < T.length; i++) if (x <= T[i][0]) { const a = T[i - 1], b = T[i]; return a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0]); } return T.at(-1)[1]; };
const crownA = lut([[-46, 68.5], [-40, 73.4], [-30, 77.2], [-20, 80], [-10, 82.4], [0, 84], [5, 84.6]]), crownB = lut([[3, 88.6], [10, 91], [20, 92.2], [35, 93.2], [57, 94]]);
const domeN = lut([[40, 67.5], [50, 63.5], [60, 58], [70, 52], [80, 44], [88, 37.6]]), domeS = lut([[56, 80.5], [65, 75], [75, 68.5], [85, 61], [95, 52], [105, 41.5], [108.5, 37.6]]);
const FIELD = 15.4, BOWL = 1.0;
let M = null;
/** grid surface f(i,j) -> [x,y,z] with smooth normals and uv(i,j) */
function grid(b, k, ni, nj, f, uv) {
  const g = b._g(k), P = [], base = []; for (let i = 0; i <= ni; i++) for (let j = 0; j <= nj; j++) P.push(f(i / ni, j / nj)); const at = (i, j) => P[Math.min(ni, Math.max(0, i)) * (nj + 1) + Math.min(nj, Math.max(0, j))];
  for (let i = 0; i <= ni; i++) for (let j = 0; j <= nj; j++) { const a = at(i - 1, j), c = at(i + 1, j), d = at(i, j - 1), e = at(i, j + 1), p = at(i, j), X = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], Y = [e[0] - d[0], e[1] - d[1], e[2] - d[2]];
    let n = [X[1] * Y[2] - X[2] * Y[1], X[2] * Y[0] - X[0] * Y[2], X[0] * Y[1] - X[1] * Y[0]]; if (Math.hypot(...n) < 1e-6) n = [0, 1, 0]; if (n[1] < 0) n = n.map(v => -v); const q = uv(i / ni, j / nj, p); base.push(b._v(g, p[0], p[1], p[2], n[0], n[1], n[2], q[0], q[1])); }
  for (let i = 0; i < ni; i++) for (let j = 0; j < nj; j++) { const a = base[i * (nj + 1) + j], c = base[(i + 1) * (nj + 1) + j]; const A = P[i * (nj + 1) + j], B = P[(i + 1) * (nj + 1) + j], D = P[i * (nj + 1) + j + 1]; const up = (B[2] - A[2]) * (D[0] - A[0]) - (B[0] - A[0]) * (D[2] - A[2]) > 0; up ? g.i.push(a, c, c + 1, a, c + 1, a + 1) : g.i.push(a, c + 1, c, a, a + 1, c + 1); }
}
function arch(b, v0, v1, hw, base, crown, dN, dS, n) {
  const h = (w, v) => base + (crown(v) - base) * (1 - w * w); let L = 0; const arc = [0]; for (let i = 1; i <= 40; i++) { const a = (i - 1) / 20 - 1, c = i / 20 - 1; L += Math.hypot(hw / 20, h(c, v1) - h(a, v1)); arc.push(L); }
  grid(b, 'roof', n, n > 20 ? 14 : 5, (i, j) => { const w = i * 2 - 1, v = v0 + (v1 - v0) * j; return [w * hw, h(w, v), v]; }, (i, j, p) => [arc[Math.round(i * 40)] ?? 0, p[2]]);
  for (const [v, d, s] of [[v0, dN, -1], [v1, dS, 1]]) for (let i = 0; i < n; i++) { const w0 = i / n * 2 - 1, w1 = (i + 1) / n * 2 - 1, a = h(w0, v), c = h(w1, v), l = (w, y) => Math.max(base - 3, y - d); const q = [[w0 * hw, l(w0, a), v], [w1 * hw, l(w1, c), v], [w1 * hw, c, v], [w0 * hw, a, v]], uv = q.map(p => [p[0], p[1]]); s > 0 ? b.quad('gable', ...q, uv) : b.quad('gable', q[1], q[0], q[3], q[2], [uv[1], uv[0], uv[3], uv[2]]); }
  for (const s of [-1, 1]) b.box('steel', s * (hw + 0.6), base - 4.5, (v0 + v1) / 2, 2.2, 4.6, v1 - v0);
}
function dome(b, R, cut, sgn, h, n) {
  grid(b, 'roof', n, n > 20 ? 16 : 6, (i, j) => { const v = cut + (R - 0.05 - cut) * j, u = (i * 2 - 1) * Math.sqrt(R * R - v * v); return [u, h(Math.hypot(u, v)), v * sgn]; }, (i, j, p) => [Math.atan2(p[0], Math.abs(p[2])) * R * 0.75 + 500, Math.hypot(p[0], p[2])]);
}
function sign(ctx, text, w, h) {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 128; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.font = '700 100px "Helvetica Neue",Arial,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 512, 68, 1000);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; const m = new THREE.MeshStandardMaterial({ map: t, alphaTest: 0.4, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.05, roughness: 0.5 }); ctx.materials.register(m); return new THREE.Mesh(new THREE.PlaneGeometry(w, h), m);
}
function materials(ctx, lib) {
  if (M) return M; const led = new LedShow(ctx.env);
  const roof = patched(ctx, led, { color: 0xffffff, roughness: 0.55, side: THREE.DoubleSide }, { key: 'rcroof',
    color: `{vec2 fw=fwidth(vUv);float dome=step(200.,vUv.x);float s=dome>.5?abs(fract(vUv.x/5.5+.5)-.5)*5.5:abs(fract(vUv.y/3.1+.5)-.5)*3.1,f=dome>.5?fw.x:fw.y;float t=dome>.5?abs(fract(vUv.y/9.+.5)-.5)*9.:abs(fract(vUv.x/12.+.5)-.5)*12.,g=dome>.5?fw.y:fw.x;
 float a=smoothstep(.12+f,.0,s)*(1.-smoothstep(.9,2.6,f)*.75),c=smoothstep(.10+g,.0,t)*(1.-smoothstep(1.5,5.,g));vec3 k=vec3(.80,.81,.81)*(.90+.12*cnN(vUv*vec2(.09,.35))+.05*cnN(vUv*1.1));k*=1.-.26*a-.18*c;diffuseColor.rgb=gl_FrontFacing?k:k*.35;}` });
  M = { roof,
    gable: patched(ctx, led, { color: 0xffffff, roughness: 0.6, side: THREE.DoubleSide }, { key: 'rcgable', color: `{vec2 fw=fwidth(vUv);float x=abs(fract(vUv.x/2.4)-.5)*2.4;float a=smoothstep(.1+fw.x,.0,x)*(1.-smoothstep(.5,2.,fw.x));diffuseColor.rgb=vec3(.70,.71,.715)*(1.-.35*a)*(.9+.14*cnN(vUv*.4));}` }),
    // precast concrete drum: joints, recessed glazed concourses, gates at grade, hotel windows on the north face
    wall: patched(ctx, led, { color: 0xffffff, roughness: 0.88 }, { key: 'rcwall', frag: 'float rcG;float rcL;',
      color: `{vec2 q=vUv,fw=fwidth(q);float y=vO.y,north=step(vO.z,-83.)*step(abs(vO.x),84.);float bay=north>.5?3.7:7.4,fl=north>.5?3.35:7.6,y0=north>.5?15.2:5.6;vec2 c=vec2(q.x/bay,(y-y0)/fl),i=floor(c),f=fract(c);vec2 d=fw/vec2(bay,fl)+1e-4;
 vec2 lo=north>.5?vec2(.16,.24):vec2(.07,.30),hi=north>.5?vec2(.84,.86):vec2(.93,.74);if(north<.5&&y<13.2){lo=vec2(.07,.0);hi=vec2(.93,.55);}
 vec2 e=smoothstep(lo-d,lo+d,f)*smoothstep(hi+d,hi-d,f);rcG=e.x*e.y*step(y0,y)*(north>.5?step(y,54.):step(y,28.));if(north<.5&&y>13.2)rcG*=step(.34,cnH(vec2(i.y,7.))+step(abs(vO.x),95.));rcG=mix(rcG,rcG*.0+.42*step(y0,y)*step(y,north>.5?54.:28.),smoothstep(.35,1.,max(d.x,d.y)));
 rcL=cnH(i+3.);float mu=smoothstep(.06+fw.x,.0,abs(fract(q.x/1.85+.5)-.5)*1.85)*(1.-smoothstep(.2,.8,fw.x));
 float j=max(smoothstep(.07+fw.x,.0,abs(fract(q.x/bay+.5)-.5)*bay)*(1.-smoothstep(.6,2.4,fw.x)),smoothstep(.07+fw.y,.0,abs(fract((y-y0)/3.8+.5)-.5)*3.8)*(1.-smoothstep(.5,1.6,fw.y)));
 float rib=north>.5?0.:smoothstep(.62,.5,abs(fract(q.x/14.8)-.5)*14.8-.2)*step(y,37.);vec3 k=vec3(.50,.475,.43)*(.88+.16*cnN(q*vec2(.5,.09))+.08*cnN(q*3.));k*=1.-.22*j;k*=1.+.13*rib;k*=mix(.8,1.,smoothstep(5.,11.,y));if(y>36.6)k*=1.12;
 rcG*=1.-.8*mu;diffuseColor.rgb=mix(k,vec3(.035,.045,.052),rcG);}`,
      rough: 'roughnessFactor=mix(.88,.14,rcG);', metal: 'metalnessFactor=mix(0.,.5,rcG);',
      emis: `{float n=step(vO.z,-83.)*step(abs(vO.x),84.);float gate=(1.-n)*step(vO.y,13.2);float on=max(gate,step(n>.5?.55:.35,rcL));totalEmissiveRadiance+=mix(vec3(1.,.70,.38),vec3(1.,.86,.66),gate)*rcG*on*uNight*(.35+.7*rcL)*mix(.75,1.15,gate);totalEmissiveRadiance+=diffuseColor.rgb*vec3(1.,.75,.45)*uNight*.10*exp(-max(0.,vO.y-6.)/9.);}` }),
    seats: patched(ctx, led, { color: 0xffffff, roughness: 0.8 }, { key: 'rcseat', color: `{vec2 fw=fwidth(vUv);float r=abs(fract(vUv.y/.85)-.5)*2.,a=smoothstep(.55+fw.y,.45,r);float ai=smoothstep(.06,.045,abs(fract(vUv.x/11.)-.5));float f=smoothstep(.4,1.4,fw.y);diffuseColor.rgb=mix(mix(vec3(.11,.11,.115),vec3(.02,.055,.19),mix(a,.7,f)),vec3(.36),ai*.7);}`, emis: 'totalEmissiveRadiance+=diffuseColor.rgb*uNight*.35;' }),
    field: patched(ctx, led, { color: 0xffffff, roughness: 0.95 }, { key: 'rcfield', color: `{vec2 p=vec2(vO.x,60.-vO.z);vec2 d=vec2(p.x+p.y,p.y-p.x)*.70711;float r=length(p),b=length(p-vec2(0.,18.44));float fair=step(0.,d.x)*step(0.,d.y);float st=step(.5,fract(p.y/9.));vec3 g=mix(vec3(.045,.135,.04),vec3(.06,.17,.05),st);
 float dirt=max(step(length(p),4.),step(b,2.7));dirt=max(dirt,fair*step(b,29.)*(1.-step(max(d.x,d.y),25.9)*1.)*step(27.4,max(d.x,d.y))*0.);vec2 q=abs(d-vec2(27.4,0.)),q1=abs(d-vec2(0.,27.4)),q2=abs(d-vec2(27.4));dirt=max(dirt,max(max(step(length(q),4.),step(length(q1),4.)),step(length(q2),4.)));
 float ln=fair*step(min(d.x,d.y),.14)*step(r,102.);g=mix(g,vec3(.30,.14,.07),dirt);g=mix(g,vec3(.8),ln);float R=length(vO.xz);g=mix(g,vec3(.30,.14,.07),smoothstep(74.,74.3,R));diffuseColor.rgb=g;}`, emis: 'totalEmissiveRadiance+=diffuseColor.rgb*uNight*.9;' }),
    screen: patched(ctx, led, { color: 0x050505, roughness: 0.4 }, { key: 'rcscreen', emis: `{vec2 p=vUv;float y=p.y/10.,x=p.x/33.6;vec3 c=mix(vec3(.01,.05,.28),vec3(.02,.18,.55),y);c+=vec3(.9)*step(.5,cnH(floor(p*vec2(1.6,1.1))))*step(.62,x)*step(x,.95)*step(.15,y)*step(y,.8)*.5;c=mix(c,mix(vec3(.05,.2,.06),vec3(.7,.5,.35),cnN(p*.9+uTime*.4)),step(.04,x)*step(x,.58)*step(.1,y)*step(y,.9));totalEmissiveRadiance+=c*mix(.9,1.5,uNight);}` }),
    gold: lib.mat({ color: 0xd09a2c, metalness: 0.9, roughness: 0.32, emissive: 0x2a1a04 }), steel: lib.mat({ color: 0xb9bcbd, roughness: 0.5, metalness: 0.35 }), deck: lib.mat({ color: 0x8b8a86, roughness: 0.95 }), dark: lib.mat({ color: 0x1c1f22, roughness: 0.7 }), canopy: lib.mat({ color: 0x1f3f7a, roughness: 0.4, metalness: 0.3 }),
  }; return M;
}
/** Michael Snow, "The Audience" (1989): larger-than-life gilded fans leaning out of the two north corners */
function fan(b, x, y, z, k, s = 1) {
  b.at(x, y, z, (k * 0.7 % 1 - 0.5) * 0.9 + Math.PI, s, () => { const lean = 0.9 + (k % 3) * 0.25, up = k % 4;
    b.beam('gold', [0, -0.6, 0], [0, 2.1, lean], 1.7, 1.2, 9); b.add('gold', new THREE.SphereGeometry(1.0, 12, 9), new THREE.Matrix4().makeTranslation(0, 3.2, lean + 0.35)); b.add('gold', new THREE.SphereGeometry(0.28, 6, 5), new THREE.Matrix4().makeTranslation(0, 3.1, lean + 1.35)); b.add('gold', new THREE.SphereGeometry(1.1, 10, 7), new THREE.Matrix4().makeTranslation(0, 1.7, lean * 0.8));
    for (const q of [-1, 1]) { const el = [q * 1.7, up === 0 ? 2.4 : 1.1, lean + 0.7], ha = up === 0 ? [q * 1.2, 4.9, lean + 0.9] : up === 1 ? [q * 0.6, 2.7, lean + 1.7] : up === 2 && q > 0 ? [q * 2.4, 2.1, lean + 2.8] : [q * 0.9, 0.6, lean + 1.7]; b.beam('gold', [q * 0.8, 2.0, lean * 0.9], el, 0.55, 0.55, 7); b.beam('gold', el, ha, 0.45, 0.45, 7); b.add('gold', new THREE.SphereGeometry(0.42, 7, 6), new THREE.Matrix4().makeTranslation(...ha)); } });
}
function shell(b, far) {
  b.prism('wall', OUT, BOWL, 38.5, { cap: false });
  const hole = Array.from({ length: far ? 24 : 72 }, (_, i) => { const a = i / (far ? 24 : 72) * Math.PI * 2, s = Math.sin(a), r = s < 0 ? 102 - 15.5 * s * s : 102; return [Math.cos(a) * r, s * r]; }); b.cap('deck', OUT, 38.4, [hole]);
  b.prism('wall', HOTEL, 38.4, 54, { cap: 'deck' }); b.box('wall', 107.5, 38.4, -17, 7, 9.4, 166, 0, { top: 'deck' }); b.box('wall', -103.5, 38.4, -17, 6.8, 6.2, 162, 0, { top: 'deck' });
}
const state = { t: 0 };
const wantOpen = (ctx) => { const q = ctx.params.get('roof'); if (q) return q === 'open'; const e = ctx.env, m = e.date.getMonth(); return (m === 6 || m === 7) && (e.weather === 'clear' || e.weather === 'fair') && e.time > 11 && e.time < 23 && !(e.rain > 0.02); };
export default {
  id: 'rogers-centre', name: 'Rogers Centre', x: CX, z: CZ, y: 0, near: 1500, far: 40000, footprint: OUT.map(p => W(p[0] * 1.02, p[1] * 1.02)),
  info: { built: '1989', architect: 'Rod Robbie and Michael Allen', height: 86, text: 'Opened as SkyDome, the first stadium with a fully retractable motorized roof. Its four panels take about 20 minutes to open.' },
  solids: [{ poly: OUT.map(p => W(...p)), y0: -5, y1: 38.4 }],
  build(lib, ctx) {
    const m = materials(ctx, lib), root = new THREE.Group(), g = new THREE.Group(); g.rotation.y = ROT; root.add(g);
    const b = new lib.MeshBuilder(); shell(b); dome(b, 88, 43, -1, domeN, 48);
    // bowl, field, scoreboard
    b.cap('field', circle(80, 64), FIELD); rev(b, 'dark', [[79.8, FIELD + 3], [79.8, FIELD]], 72); const dk = (r0, y0, r1, y1, a0, a1) => rev(b, 'seats', [[r1, y1], [r0, y0]], 72, { a0, a1, len: true, rRef: r1 });
    dk(80, 18.2, 97, 25); dk(90, 26.4, 99, 30, -0.75, Math.PI + 0.75); dk(88, 32, 104, 42.5, -0.6, Math.PI + 0.6); rev(b, 'dark', [[90, 26.4], [90, 25]], 72, { a0: -0.75, a1: Math.PI + 0.75 }); rev(b, 'dark', [[88, 32], [88, 30.4]], 72, { a0: -0.6, a1: Math.PI + 0.6 });
    b.quad('screen', [-16.8, 27, -84], [16.8, 27, -84], [16.8, 37, -84], [-16.8, 37, -84]); b.box('dark', 0, 19, -86, 100, 20, 3.4);
    // buttress fins and gates around the drum
    for (let i = 0; i < 19; i++) { const a = (i + 0.5) / 19 * Math.PI * 0.8 + Math.PI * 0.1, x = Math.cos(a) * 112.3, z = Math.sin(a) * 112.3; b.box('deck', x, 4, z, 1.5, 32.5, 1.8, Math.PI / 2 - a); if (i % 3 === 1) b.box('canopy', Math.cos(a) * 114.5, 11.4, Math.sin(a) * 114.5, 14, 0.7, 5, Math.PI / 2 - a); }
    b.box('wall', 1, 4, 113.5, 44, 16, 6, 0, { top: 'deck' });
    // corner niches with the gilded figures
    for (const [s, x0, z0] of [[1, 105, -101], [-1, -95, -99.5]]) { b.box('dark', x0, 23.2, z0 + 0.4, 13, 8.6, 1.6); b.box('deck', x0, 22.4, z0 - 0.6, 15, 0.9, 4.4); b.box('deck', x0, 31.8, z0 - 0.3, 15, 0.9, 3.4); for (let i = 0; i < 7; i++) fan(b, x0 - 5.4 + i * 1.8, 23.9 + (i % 2) * 2.2, z0 - 0.5 - (i % 2 ? 0 : 0.6), i + (s > 0 ? 0 : 4), 0.86); }
    g.add(b.build(m));
    const part = (fn) => { const q = new lib.MeshBuilder(); fn(q); const o = q.build(m); g.add(o); return o; };
    const p = { a: part(q => arch(q, -46, 4, 101.5, 47, crownA, 6, 5, 40)), b: part(q => arch(q, 3, 57.5, 103, 51, crownB, 6, 13, 40)), s: part(q => dome(q, 108.5, 56, 1, domeS, 48)) };
    for (const [x, z, r] of [[111.3, 25, Math.PI / 2], [-106.3, 20, -Math.PI / 2], [0, 116.8, 0]]) { const s = sign(ctx, 'ROGERS CENTRE', z > 100 ? 36 : 48, z > 100 ? 4.5 : 6); s.position.set(x, z > 100 ? 16.5 : 41.5, z); s.rotation.y = r; g.add(s); }
    state.t = wantOpen(ctx) ? 1 : 0; root.userData.p = p; pose(p); return root;
  },
  buildFar(lib, ctx) { const m = materials(ctx, lib), root = new THREE.Group(), b = new lib.MeshBuilder(); shell(b, true); dome(b, 88, 43, -1, domeN, 10); arch(b, -46, 4, 101.5, 47, crownA, 6, 5, 12); arch(b, 3, 57.5, 103, 51, crownB, 6, 13, 12); dome(b, 108.5, 56, 1, domeS, 12); const g = b.build(m); g.rotation.y = ROT; root.add(g); return root; },
  /** what update() turns, moves or hides; everything else may be merged with the other landmarks */
  moves: (o) => Object.values(o.userData.p || {}),
  update(dt, ctx, o) { const p = o.userData.p; if (!p) return; const w = wantOpen(ctx) ? 1 : 0; if (state.t === w) return; state.t = w > state.t ? Math.min(1, state.t + dt / 75) : Math.max(0, state.t - dt / 75); pose(p); },
};
/** open order: the south dome turns under the arches first, then both arches roll north and nest */
function pose(p) { const e = (a, b) => { const x = Math.min(1, Math.max(0, (state.t - a) / (b - a))); return x * x * (3 - 2 * x); }, r = e(0.35, 1), m = e(0, 0.6); p.b.position.z = -101 * m; p.a.position.z = -51 * m; p.s.rotation.y = Math.PI * r; }
