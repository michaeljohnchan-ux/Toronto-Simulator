// CN Tower: the world origin. Measured from the 1 m lidar and Overture parts (y = metres above the lake; the tower's own 0 is about y = 0):
// axis (-2.48,-2.48), legs pointing 75.4 / 195.4 / 315.4 degrees (x toward z), 31 m reach at grade, EdgeWalk ledge y 355, main roof 364.4, SkyPod 445-454.
import * as THREE from 'three';
import { loft, rev, circle, LedShow, patched, D2R } from './_cnprecinct_lib.js';
import { interior, decks, interactions } from './_cnprecinct_lookout.js';
const AX = -2.48, AZ = -2.48, G0 = 4.4, LEG = [75.4, 195.4, 315.4], TOP = 554;
const mix = (a, b, t) => a + (b - a) * Math.min(1, Math.max(0, t));
/** Shaft dimensions at height y: leg tip reach/half width, leg root reach/half width, valley (elevator face) apothem. */
export function shaft(y) {
  const h = Math.max(0, y - G0), t = h / 326, q = Math.pow(Math.max(0, 1 - h / 331), 1.62);
  const rr = mix(8.8, 7.7, t), rw = mix(4.65, 4.2, t), a = Math.hypot(rr, rw), an = Math.atan2(rw, rr), hv = Math.PI / 3 - an;
  return { rt: rr + 1.7 + 20.6 * q + 1.1 * Math.exp(-h / 7), tw: mix(2.85, 3.5, t * t), rr, rw, va: a * Math.cos(hv), vw: a * Math.sin(hv) };
}
const CH = [1.05, 3.3], DEEP = 1.25;                     // twin elevator channels in each valley: |lateral| range, depth
function section(y) {
  const s = shaft(y), P = [];
  for (const d of LEG) {
    const c = Math.cos(d * D2R), q = Math.sin(d * D2R), e = (r, l) => P.push([c * r - q * l, q * r + c * l]);
    e(s.rr, -s.rw); e(s.rt - 0.35, -s.tw); e(s.rt, -s.tw + 0.35); e(s.rt, s.tw - 0.35); e(s.rt - 0.35, s.tw);
    const v = (d + 60) * D2R, vc = Math.cos(v), vq = Math.sin(v), w = (r, l) => P.push([vc * r - vq * l, vq * r + vc * l]), A = s.va, B = A - DEEP;
    w(A, -s.vw); w(A, -CH[1]); w(B, -CH[1]); w(B, -CH[0]); w(A, -CH[0]); w(A, CH[0]); w(B, CH[0]); w(B, CH[1]); w(A, CH[1]);
  }
  return { y, p: P };
}
const SEG = 14, segKey = (i) => (i % SEG === 7 || i % SEG === 11) ? 'slot' : 'conc';
/** upper shaft (roof of the main pod to the SkyPod): plain hexagon with one slot on three faces */
function upper(y) {
  const t = (y - 340) / 105, a = mix(7.15, 5.3, t), P = [];
  for (const d of LEG) for (const [o, sl] of [[0, 0], [60, 1]]) { const v = (d + o) * D2R, c = Math.cos(v), q = Math.sin(v), w = a * Math.tan(Math.PI / 6), e = (r, l) => P.push([c * r - q * l, q * r + c * l]); e(a, -w); if (sl) { e(a, -0.75); e(a - 0.5, -0.75); e(a - 0.5, 0.75); e(a, 0.75); } }
  return { y, p: P };
}
const upKey = (i) => i % 6 === 3 ? 'slot' : 'conc';

// Pod profiles [radius, y] -------------------------------------------------------------
const RADOME = [[10.6, 332.6], [11.6, 331.0], [13.2, 329.9], [15.2, 329.3], [17.2, 329.4], [18.9, 330.1], [20.3, 331.4], [21.2, 333.1], [21.5, 334.9], [21.2, 336.6], [20.4, 337.8], [19.6, 338.3]];
const MAST = [[3.55, 456], [3.55, 478], [3.05, 478.6], [3.05, 508], [2.2, 508.8], [2.2, 527], [1.5, 527.6], [1.5, 540], [0.85, 540.5], [0.85, 549], [0.22, 549.4], [0.12, TOP]];

let led = null, M = null;
function materials(ctx, lib) {
  if (M) return M; led = new LedShow(ctx.env); const tx = ctx.assets.pbr('concrete');
  const VAL = `float cnV(vec2 p,out float lat,out float dep){vec2 d0=vec2(cos(${(LEG[0] + 60) * D2R}),sin(${(LEG[0] + 60) * D2R})),d1=vec2(-.5*d0.x-.8660254*d0.y,.8660254*d0.x-.5*d0.y),d2=vec2(-.5*d0.x+.8660254*d0.y,-.8660254*d0.x-.5*d0.y);
 float a=dot(p,d0),b=dot(p,d1),c=dot(p,d2);vec2 d=a>b&&a>c?d0:(b>c?d1:d2);dep=max(a,max(b,c));lat=dot(p,vec2(-d.y,d.x));vec3 n=normalize(vON);float h=length(n.xz)+1e-4;vec2 L=d*(9.4-dep)-vec2(-d.y,d.x)*sign(lat)*(abs(lat)-2.2);float r=length(L);return max(0.,dot(n.xz/h,L/max(r,.3))*.75+.35)/(.55+r*.62);}`;
  M = {
    // slip-formed concrete: vertical board marks, day-by-day pour bands, water stains, LED spill in the three valleys
    conc: patched(ctx, led, { ...tx, map: null, color: 0xffffff, roughness: 0.92, metalness: 0, metalnessMap: null, aoMap: null }, {
      key: 'conc', frag: VAL,
      color: `{float y=vO.y,ang=atan(vO.z,vO.x);vec2 q=vec2(vUv.x+floor(ang*1.9)*7.,y);vec2 fw=fwidth(vUv);
 float lift=cnH(vec2(floor(y/6.1),3.))*.6+cnH(vec2(floor(y/1.22),9.))*.4;float ln=smoothstep(.05+fw.y,.0,abs(fract(y/1.22+.5)-.5)*1.22)*(1.-smoothstep(.15,.6,fw.y));
 float ln6=smoothstep(.09+fw.y,.0,abs(fract(y/6.1+.5)-.5)*6.1)*(1.-smoothstep(1.,4.,fw.y));
 float bd=(cnH(vec2(floor(q.x/.19),floor(y/1.22)))-.5)*(1.-smoothstep(.05,.2,fw.x));float jt=smoothstep(.03+fw.x,.0,abs(fract(q.x/1.52+.5)-.5)*1.52)*(1.-smoothstep(.15,.6,fw.x));
 float st=cnN(vec2(q.x*1.7,y*.035))*.6+cnN(vec2(q.x*.45,y*.012+4.))*.4;float bl=cnN(vec2(q.x*.22+9.,y*.03));
 vec3 c=mix(vec3(.405,.392,.365),vec3(.50,.487,.455),bl);c*=.93+.14*lift;c*=1.-.10*ln-.09*ln6-.10*jt+.10*bd;c*=mix(1.,.76+.36*st,.75);
 c*=mix(.72,1.,smoothstep(4.,16.,y));c*=1.-.28*smoothstep(318.,330.,y)*step(y,332.);diffuseColor.rgb=c*(.86+.28*cnN(q*9.));}`,
      emis: `if(uNight>.01){float la,de;float g=vO.y<340.?cnV(vO.xz,la,de):.10;float a=atan(vO.z,vO.x);float dash=.86+.14*step(.35,fract(vO.y/3.05));
 totalEmissiveRadiance+=cnLed(vO.y,a)*g*dash*uNight*.55*smoothstep(8.,30.,vO.y)*diffuseColor.rgb*2.2;
 totalEmissiveRadiance+=diffuseColor.rgb*vec3(1.,.72,.42)*.09*uNight*exp(-max(0.,vO.y-5.)/16.);}` }),
    // glazed elevator shafts, dark by day; the LED runs live in here
    slot: patched(ctx, led, { color: 0xffffff, roughness: 0.25, metalness: 0.35 }, {
      key: 'slot', frag: 'float cnS;',
      color: `{float w=1.125,x=vUv.x,y=vUv.y/3.05;vec2 fw=fwidth(vec2(x,vUv.y));float m=smoothstep(.07+fw.x,.07,abs(abs(x)-w*.5)),r=smoothstep(.16+fw.y,.16,abs(fract(y)-.5)*3.05);
 float fade=1.-smoothstep(.8,3.,fw.y);cnS=max(m*(1.-smoothstep(.2,.7,fw.x)),r*fade);vec3 gl=mix(vec3(.018,.024,.03),vec3(.05,.06,.066),cnH(vec2(floor(y),floor(x))));diffuseColor.rgb=mix(gl,vec3(.21,.205,.195),mix(cnS,.16,1.-fade));}`,
      rough: 'roughnessFactor=mix(.14,.75,cnS);',
      emis: `{float y=vUv.y,a=atan(vO.z,vO.x),fw=fwidth(y);float d=abs(fract(y/1.525)-.5)*2.;float run=mix(.35+.95*smoothstep(.75,.15,d),.82,smoothstep(.4,1.6,fw));float e=smoothstep(1.25,.2,abs(vUv.x));
 totalEmissiveRadiance+=cnLed(y,a)*run*(.45+.75*e)*uNight*2.6*smoothstep(8.,20.,y)*(1.-.5*cnS);}` }),
    // white cladding: radome donut, fascias, SkyPod, mast (red bands)
    white: patched(ctx, led, { color: 0xffffff, roughness: 0.42, metalness: 0.0 }, {
      key: 'white', frag: '',
      color: `{float y=vO.y,a=atan(vO.z,vO.x),r=length(vO.xz);vec2 fw=fwidth(vUv);vec3 c=vec3(.80,.80,.785);
 float n=y<339.?48.:(y<360.?72.:(y<456.?24.:4.));float s=abs(fract(a/6.2831853*n+.5)-.5)/n*6.2831853*r;float j=smoothstep(.035+fw.x,.0,s)*(1.-smoothstep(.2,.9,fw.x));
 float hj=y>456.?smoothstep(.05+fw.y,.0,abs(fract(y/6.1+.5)-.5)*6.1)*(1.-smoothstep(1.,3.,fw.y)):0.;c*=1.-.32*j-.35*hj;
 c*=.94+.10*cnN(vec2(a*r*.5,y*.35));if(y<339.)c*=mix(vec3(.93,.94,.95),vec3(1.),cnN(vec2(a*14.,y*.4)));
 if(y>456.){float red=step(508.8,y)*step(y,515.)+step(527.6,y)*step(y,540.4)*0.+step(540.4,y)*step(y,549.4);c=mix(c*.93,vec3(.52,.035,.03),red);}diffuseColor.rgb=c;}`,
      rough: 'if(vO.y<339.)roughnessFactor=.62;',
      emis: `if(uNight>.01){float y=vO.y,a=atan(vO.z,vO.x),r=length(vO.xz);float g=0.;
 g+=smoothstep(329.,331.,y)*step(y,339.)*(.30+.75*smoothstep(12.,21.,r))*(.55+.45*smoothstep(338.4,331.,y));
 g+=step(353.4,y)*step(y,357.)*.55; g+=step(436.,y)*step(y,456.)*(.75-.35*smoothstep(448.,456.,y)); g+=step(456.,y)*mix(.75,.42,smoothstep(456.,540.,y))*(.75+.25*max(0.,cos(a*3.)));
 vec3 L=y>456.?cnLed(y,0.):cnPod(y,a);totalEmissiveRadiance+=L*g*uNight*1.15*(.25+diffuseColor.rgb);}` }),
    // the sloping crown above the EdgeWalk, louvred steel, washed by the ring of LED floods on the ledge
    crown: patched(ctx, led, { color: 0xffffff, roughness: 0.45, metalness: 0.55 }, {
      key: 'crown',
      color: `{float a=atan(vO.z,vO.x),y=vO.y;vec2 fw=fwidth(vUv);float s=abs(fract(a/6.2831853*72.+.5)-.5)/72.*6.2831853*17.;float j=smoothstep(.05+fw.x,.0,s)*(1.-smoothstep(.3,1.2,fw.x));
 float lv=.5+.5*sin(y*21.);lv=mix(lv,.5,smoothstep(.08,.25,fw.y));vec3 c=mix(vec3(.40,.41,.42),vec3(.56,.57,.575),lv*.5+.3*cnH(vec2(floor(a/6.2831853*72.),2.)));if(y>363.)c=vec3(.6);diffuseColor.rgb=c*(1.-.4*j);}`,
      emis: `{float y=vO.y,a=atan(vO.z,vO.x);float sp=.72+.28*cos(a*36.);totalEmissiveRadiance+=cnPod(y,a)*uNight*1.7*sp*mix(1.15,.28,smoothstep(355.,364.,y))*step(y,364.4);}` }),
    // observation level glazing
    glass: patched(ctx, led, { color: 0xffffff, roughness: 0.08, metalness: 0.85 }, {
      key: 'pglass', frag: 'float cnF;',
      color: `{float a=vUv.x/22.*72./6.2831853;vec2 fw=fwidth(vec2(a,vUv.y));float m=abs(fract(a+.5)-.5)*1.92;cnF=smoothstep(.06+fw.x*1.92,.05,m)*(1.-smoothstep(.25,.8,fw.x));float t=cnH(vec2(floor(a),floor(vUv.y/5.)));
 diffuseColor.rgb=mix(vec3(.052,.066,.076)*(.8+.5*t),vec3(.30,.31,.32),mix(cnF,.08,smoothstep(.25,.8,fw.x)));}`,
      rough: 'roughnessFactor=mix(.07,.5,cnF);', metal: 'metalnessFactor=mix(.88,.3,cnF);',
      emis: `{float a=vUv.x/22.*72./6.2831853,t=cnH(vec2(floor(a),floor(vUv.y/5.)+3.));float lk=step(vUv.y,349.),sk=step(440.,vUv.y);vec3 w=mix(vec3(1.,.62,.30),vec3(.95,.78,.62),lk);
 totalEmissiveRadiance+=w*(1.-cnF)*uNight*mix(.42,.26,lk)*(.35+.9*t)*(.6+.4*cnN(vec2(vUv.x*1.4,vUv.y*2.)));if(sk>.5)totalEmissiveRadiance+=cnPod(vUv.y,0.)*uNight*.35;}` }),
    dark: lib.mat({ color: 0x23272a, roughness: 0.6, metalness: 0.5 }), steel: lib.mat({ color: 0x8d9296, roughness: 0.45, metalness: 0.7 }), baseglass: lib.facade({ floor: 3.85, bay: 1.9, spandrel: 0.12, frame: [0.12, 0.09], glass: 0x4a6470, wall: 0xc8cac8, litRatio: 0.8, litColor: 0xffd6a0, base: 3.5, seed: 5 }), white2: lib.mat({ color: 0xd9dad6, roughness: 0.5 }), granite: lib.mat({ color: 0x77736e, roughness: 0.45 }), lawn: lib.mat({ color: 0x56663b, roughness: 1 }), pool: lib.mat({ color: 0x0c1a1e, roughness: 0.04, metalness: 0.6 }), red: lib.mat({ color: 0xb01410, roughness: 0.5, emissive: 0x300200 }), roof: lib.mat({ color: 0x7d7f80, roughness: 0.95 }),
  };
  if (M.conc.normalScale) M.conc.normalScale.set(0.5, 0.5);
  return M;
}

function pod(b, S, far) {
  rev(b, 'white', RADOME, S); rev(b, 'dark', [[7.4, 332.4], [10.7, 332.6]], far ? 12 : 48);
  rev(b, 'dark', [[19.6, 338.3], [19.8, 340.0], [21.9, 340.1]], S);
  // lower level: glass floor + open SkyTerrace behind a steel screen
  rev(b, 'white', [[21.9, 340.1], [22.35, 340.2], [22.4, 341.3]], S); rev(b, 'glass', [[22.2, 341.3], [22.35, 343.9]], S); rev(b, 'white', [[22.35, 343.9], [22.95, 344.1], [23.0, 345.2]], S);
  rev(b, 'glass', [[22.85, 345.2], [23.15, 348.7]], S); rev(b, 'white', [[23.15, 348.7], [23.5, 348.8], [23.5, 350.1]], S);
  rev(b, 'glass', [[23.35, 350.1], [23.05, 353.5]], S); rev(b, 'white', [[23.05, 353.5], [23.3, 353.6], [23.05, 354.7], [22.2, 355.0]], S);
  rev(b, 'steel', [[22.2, 355.0], [18.3, 355.0]], S); rev(b, 'crown', [[18.3, 355.0], [15.95, 363.6]], S); rev(b, 'white', [[15.95, 363.6], [16.15, 363.7], [16.15, 365.1], [15.8, 365.1]], S); rev(b, 'roof', [[15.8, 365.1], [15.7, 364.4], [5, 364.5]], far ? 16 : S);
}
function skypod(b, S) {
  rev(b, 'white', [[5.4, 437.6], [6.3, 440.4], [8.05, 443.6], [8.45, 445.4]], S); rev(b, 'glass', [[8.35, 445.4], [8.5, 448.0]], S); rev(b, 'white', [[8.5, 448.0], [8.7, 448.1], [8.7, 449.1], [7.9, 449.9], [5.2, 453.9], [4.2, 454.6], [3.9, 456]], S);
}
/** base building north of the shaft (roof 12.6 with lantern boxes at 19), the raised entrance roof to the west (y 18.9), pool and plaza benches; world outline from Overture + lidar */
const BASE = [[-74.1, -21.1], [-81, -18.9], [-78.6, -12.4], [-68.1, -3.4], [-63.1, -9.2], [-59.3, -6], [-47.2, -9.5], [-40.7, -12.2], [-39.5, -14.2], [-31.7, -12.6], [-27.4, -20.5], [-22.9, -25.6], [-14.2, -31.1], [-4.8, -33.3], [5.4, -32.7], [11.3, -30.6], [17, -27], [19.7, -24.2], [25.6, -25], [30, -29.5], [30.8, -34.4], [27.9, -40.2], [29, -41.8], [36.1, -43.8], [38.9, -56.4]].map(p => [p[0] - AX, p[1] - AZ]);
const CANOPY = [[-62, -13.4], [-30, -13], [-23.5, -9], [-24, 12.8], [-60, -5.6]].map(p => [p[0] - AX, p[1] - AZ]);
function baseBuilding(b) {
  b.prism('baseglass', BASE, 3.5, 11.2, { cap: false }); b.prism('white2', BASE, 11.2, 12.8, { cap: 'lawn' }); for (const [x, z] of [[-24, -34.5], [0, -41], [25, -48.5]]) b.box('baseglass', x - AX, 12.6, z - AZ, 15, 6.4, 7.5, 0.285, { top: 'roof' });
  b.prism('white2', CANOPY, 17.9, 18.9, { cap: 'roof', floor: 'white2' }); b.prism('baseglass', CANOPY.map(p => [p[0] * 0.92 - 3.3, p[1] * 0.8 + 0.2]), 3.5, 17.9, { cap: false }); for (const [x, z] of [[-57, -6], [-46, 0.2], [-36, 5.4], [-26.5, 10.4]]) b.cyl('white2', x - AX, 3.5, z - AZ, 0.32, 0.32, 14.5, 12);
  // reflecting pool in the east valley with a granite rim
  const a0 = -10 * D2R, a1 = 42 * D2R, arc = (r0, r1) => { const P = []; for (let i = 0; i <= 16; i++) { const a = a0 + (a1 - a0) * i / 16; P.push([Math.cos(a) * r1, Math.sin(a) * r1]); } for (let i = 16; i >= 0; i--) { const a = a0 + (a1 - a0) * i / 16; P.push([Math.cos(a) * r0, Math.sin(a) * r0]); } return P; };
  b.prism('granite', arc(15, 27), 3.5, 5.35, { cap: false }); b.cap('pool', arc(15.4, 26.6), 5.2); rev(b, 'granite', [[27, 5.35], [26.5, 5.35], [26.5, 5.1]], 20, { a0, a1 }); rev(b, 'granite', [[15.5, 5.1], [15.5, 5.35], [15, 5.35]].reverse(), 20, { a0, a1 });
  for (let i = 0; i < 9; i++) { const a = (95 + i * 11) * D2R, r = 24; b.box('granite', Math.cos(a) * r, 4.2, Math.sin(a) * r, 0.6, 1.7, 2.6, -a); }
}
const DK = decks(AX, AZ), poly = (y) => section(y).p.filter((_, i) => { const k = i % 14; return k < 6 || k === 13; }).map(p => [p[0] + AX, p[1] + AZ]);
export default {
  id: 'cn-tower', name: 'CN Tower', x: AX, z: AZ, y: 0, near: 2500, far: 60000, footprint: circle(33, 24, AX, AZ), hide: { building: [BASE.map(p => [p[0] + AX, p[1] + AZ]), circle(14, 10, -36, 8)], tree: [BASE.map(p => [p[0] + AX, p[1] + AZ]), CANOPY.map(p => [p[0] + AX, p[1] + AZ])] },
  solids: [{ poly: poly(5), y0: 0, y1: 12 }, { poly: poly(12), y0: 12, y1: 40, noTop: true }, { poly: poly(40), y0: 40, y1: 130, noTop: true }, { poly: poly(130), y0: 130, y1: 336, noTop: true }, { poly: BASE.map(p => [p[0] + AX, p[1] + AZ]), y0: 0, y1: 12.8 }, ...DK.solids], floors: DK.floors,
  info: { built: '1976', architect: 'John Andrews, WZMH, E.R. Baldwin; engineer Franz Knoll', height: 553.3, text: 'The tallest free-standing structure in the world from 1975 to 2007: a slip-formed concrete Y shaft, a seven-storey pod at 342-351 m, the SkyPod at 447 m and a 102 m antenna set by helicopter.' },
  build(lib, ctx) {
    const m = materials(ctx, lib), b = new lib.MeshBuilder(), S = 96;
    const ys = [2]; for (let y = G0; y < 40; y += 5) ys.push(y); for (let y = 45; y < 330; y += 15) ys.push(y); ys.push(333);
    loft(b, ys.map(section), segKey); loft(b, [364.4, 385, 405, 425, 441].map(upper), upKey);
    pod(b, S); skypod(b, 64); rev(b, 'white', MAST, 24, { rRef: 3 });
    for (const [r, y] of [[3.55, 456.4], [3.55, 467], [3.55, 477.6], [3.05, 488], [3.05, 498], [3.05, 507.4], [2.2, 517.5], [2.2, 526.4], [1.5, 533.5], [1.5, 539.5], [0.85, 548.6]]) rev(b, 'steel', [[r, y], [r + 0.22, y + 0.04], [r + 0.22, y + 0.34], [r, y + 0.38]], 24, { rRef: 3 });
    // EdgeWalk: overhead rail on posts around the crown, grated ledge lip, red rim
    rev(b, 'red', [[22.2, 355.02], [22.32, 355.02], [22.32, 355.22], [22.2, 355.22]], S);
    rev(b, 'red', [[19.35, 358.0], [19.55, 358.0], [19.55, 358.25], [19.35, 358.25], [19.35, 358.0]], S);
    for (let i = 0; i < 36; i++) { const a = i / 36 * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); b.beam('steel', [17.5 * c, 357.7, 17.5 * s], [19.45 * c, 358.1, 19.45 * s], 0.14); b.beam('steel', [17.2 * c, 359.3, 17.2 * s], [19.45 * c, 358.2, 19.45 * s], 0.08); }
    // roof clutter: dishes, plant, window-washing rig, handrail
    for (let i = 0; i < 14; i++) { const a = i / 14 * Math.PI * 2 + 0.2, r = 11 + (i * 37 % 5) * 0.6; b.box(i % 3 ? 'steel' : 'dark', Math.cos(a) * r, 364.4, Math.sin(a) * r, 1.4 + i % 3 * 0.7, 1.1 + i % 4 * 0.5, 1.2 + i % 2, a); }
    for (let i = 0; i < 9; i++) { const a = i / 9 * Math.PI * 2, r = 14.6; b.cyl('steel', Math.cos(a) * r, 364.4, Math.sin(a) * r, 0.06, 0.05, 3 + i % 3 * 1.6, 6); }
    b.beam('steel', [7.5, 366.4, 2], [15.4, 367.4, 5.2], 0.5); b.box('dark', 9, 364.4, 2.6, 1.8, 2.2, 1.8, 0.4);
    baseBuilding(b); const g = b.build(m);
    const inn = interior(lib); inn.visible = false; g.add(inn); g.userData.inn = inn; interactions(ctx, AX, AZ, (x, z) => ctx.heightAt(x, z));
    // glass-fronted elevators: 6 cars, two per valley
    const e = new lib.MeshBuilder(); e.box('car', 0, 0, 0, 2.0, 2.9, 1.5); const car = e.build({ car: carMat(ctx) }).children[0], cars = new THREE.InstancedMesh(car.geometry, car.material, 6); cars.frustumCulled = false; cars.castShadow = false; cars.name = 'elevators'; g.add(cars); g.userData.cars = cars;
    g.add(strobes()); return g;
  },
  buildFar(lib, ctx) {
    const m = materials(ctx, lib), b = new lib.MeshBuilder(); loft(b, [2, 20, 60, 110, 170, 240, 333].map(section), segKey); loft(b, [364.4, 441].map(upper), upKey); pod(b, 20, true); skypod(b, 10); rev(b, 'white', MAST, 6, { rRef: 3 });
    const g = b.build(m); g.add(strobes()); return g;
  },
  /** what update() turns, moves or hides; everything else may be merged with the other landmarks */
  moves: (g) => [g.userData.inn, g.userData.cars],
  update(dt, ctx, g) {
    led.update(dt); const cp = ctx.camera.position; if (g.userData.inn) g.userData.inn.visible = cp.y > 325 && cp.y < 372 && Math.hypot(cp.x - AX, cp.z - AZ) < 60; const inPod = cp.y > 340 && cp.y < 349.5 && Math.hypot(cp.x - AX, cp.z - AZ) < 23.5; if (inPod !== !!g.userData.near) { g.userData.near = inPod; ctx.engine.nearOverride = inPod ? 0.2 : undefined; } const c = g.userData.cars; if (!c) return; const t = ctx.env.elapsed;
    for (let i = 0; i < 6; i++) { const T = 166, p = (t + i * 47.3) % T, u = p < 58 ? p / 58 : p < 83 ? 1 : p < 141 ? 1 - (p - 83) / 58 : 0, k = u * u * (3 - 2 * u), y = 8 + k * 333, s = shaft(y), v = (LEG[i >> 1] + 60) * D2R, l = i & 1 ? 2.17 : -2.17, r = s.va - 0.35;
      _q.setFromAxisAngle(_up, Math.PI / 2 - v); _p.set(Math.cos(v) * r - Math.sin(v) * l, y, Math.sin(v) * r + Math.cos(v) * l); c.setMatrixAt(i, _m.compose(_p, _q, _one)); }
    c.instanceMatrix.needsUpdate = true;
  },
};
const _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _m = new THREE.Matrix4(), _up = new THREE.Vector3(0, 1, 0), _one = new THREE.Vector3(1, 1, 1);
let _car = null, _strobe = null;
const carMat = (ctx) => _car ||= patched(ctx, led, { color: 0xffffff, roughness: 0.15, metalness: 0.5 }, { key: 'car',
  color: '{float f=step(.35,vUv.y)*step(vUv.y,2.6)*step(.12,vUv.x)*step(vUv.x,1.88);diffuseColor.rgb=mix(vec3(.75),vec3(.09,.11,.12),f);}', emis: '{float f=step(.35,vUv.y)*step(vUv.y,2.6)*step(.12,vUv.x)*step(vUv.x,1.88);totalEmissiveRadiance+=vec3(1.,.8,.55)*f*mix(.12,2.2,uNight);}' });
/** aviation strobes: white flash by day, red + white at night; screen-space sized so they read from across the city */
function strobes() {
  const L = [[0, TOP + 0.3, 0, 1]]; for (const [r, y, n, w] of [[3.75, 508.2, 3, 1], [1.7, 540, 3, .8], [8.9, 449.3, 3, .8], [16.4, 365.4, 6, .7]]) for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2 + 0.4; L.push([Math.cos(a) * r, y, Math.sin(a) * r, w]); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(L.flatMap(p => p.slice(0, 3)), 3)); g.setAttribute('w', new THREE.Float32BufferAttribute(L.map(p => p[3]), 1));
  _strobe ||= new THREE.ShaderMaterial({ uniforms: { uTime: led.U.uTime, uNight: led.U.uNight }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: 'attribute float w;varying float vI;uniform float uTime,uNight;void main(){vec4 v=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*v;gl_Position.z-=.0004*gl_Position.w;float f=fract(uTime*.66);float on=exp(-f*14.)+.6*exp(-max(0.,f-.12)*30.)*step(.12,f);vI=w*(on*mix(.7,1.6,uNight)+.22*uNight);gl_PointSize=clamp(1500./-v.z,3.,22.)*mix(.7,1.3,uNight)*w;}',
    fragmentShader: 'varying float vI;uniform float uNight;void main(){float r=length(gl_PointCoord-.5)*2.;float g=exp(-r*r*9.)+.22*max(0.,1.-r);gl_FragColor=vec4(mix(vec3(1.),vec3(1.,.32,.25),uNight*step(vI,.45))*g*vI*2.,1.);}' });
  const p = new THREE.Points(g, _strobe); p.frustumCulled = false; p.name = 'strobes'; p.renderOrder = 5; return p;
}
/** the LED programme must also advance when only the far model is shown */
export const ledUpdate = (dt) => led?.update(dt);
