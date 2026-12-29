// Ripley's Aquarium of Canada: footprint and heights from Overture + lidar (main roof 17-18, tilted entrance volume 20-22, grade 7-10).
import { LedShow, patched } from './_cnprecinct_lib.js';
const OX = 72, OZ = 10, L = (P) => P.map(p => [p[0] - OX, p[1] - OZ]);
const FOOT = [[109, -24], [96, -31], [92, -45], [72, -39], [75, -29], [37, -17], [28, 29], [21, 42], [38, 59], [80, 44], [117, 33], [122, 30], [116, -7]];
const MAIN = L([[37, -17], [77, -26], [96, -31], [109, -24], [116, -7], [122, 30], [117, 33], [80, 44], [66, 47], [30, 24]]), ENTRY = L([[29, 23], [37, 23], [62, 37], [69, 47.5], [38, 59.5], [21, 42]]), DOCK = L([[92, -45], [72, -39], [76, -26], [97, -31]]);
const clip = (P, nx, nz, d) => { const o = []; for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length], da = a[0] * nx + a[1] * nz - d, db = b[0] * nx + b[1] * nz - d; if (da >= 0) o.push(a); if ((da >= 0) !== (db >= 0)) { const t = da / (da - db); o.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); } } return o; };
/** convex plate with a sloping top: y(x,z) */
function plate(b, top, side, poly, y0, y) {
  const P = b.constructor.ccw(poly), n = P.length; for (let i = 1; i + 1 < n; i++) b.tri(top, [P[0][0], y(...P[0]), P[0][1]], [P[i + 1][0], y(...P[i + 1]), P[i + 1][1]], [P[i][0], y(...P[i]), P[i][1]]);
  for (let i = 0; i < n; i++) { const p = P[i], q = P[(i + 1) % n], l = Math.hypot(q[0] - p[0], q[1] - p[1]); if (l > 0.05) b.quad(side, [q[0], y0, q[1]], [p[0], y0, p[1]], [p[0], y(...p), p[1]], [q[0], y(...q), q[1]], [[l, y0], [0, y0], [0, y(...p)], [l, y(...q)]]); }
}
let M = null;
function mats(ctx, lib) {
  if (M) return M; const led = new LedShow(ctx.env);
  M = { // overlapping aluminium scales, blue light leaking from the gill slits
    skin: patched(ctx, led, { color: 0xffffff, roughness: 0.38, metalness: 0.6 }, { key: 'aqskin', frag: 'float aqS;', color: `{vec2 q=vec2(vUv.x+vUv.y*.55,vUv.y);vec2 c=vec2(q.x/3.,q.y/1.25);c.x+=.5*mod(floor(c.y),2.);vec2 f=fract(c),fw=fwidth(c);float j=max(smoothstep(.03+fw.x,.0,min(f.x,1.-f.x)),smoothstep(.05+fw.y,.0,f.y))*(1.-smoothstep(.3,.9,max(fw.x,fw.y)));float s=fract(q.x/10.5);aqS=smoothstep(.0,.02,s)*smoothstep(.13,.11,s)*step(9.,vUv.y)*step(vUv.y,16.);diffuseColor.rgb=mix(vec3(.55,.57,.59)*(.82+.3*cnH(floor(c)))*(1.-.4*j),vec3(.02,.09,.15),aqS);}`,
      rough: 'roughnessFactor=mix(.4,.1,aqS);', emis: 'totalEmissiveRadiance+=vec3(.02,.35,1.)*aqS*uNight*1.6;' }),
    roof: patched(ctx, led, { color: 0xffffff, roughness: 0.5, metalness: 0.35 }, { key: 'aqroof', color: '{vec2 p=vec2(vO.x*.96-vO.z*.28,vO.x*.28+vO.z*.96),fw=fwidth(p);float j=smoothstep(.04+fw.y,.0,abs(fract(p.y/1.2+.5)-.5)*1.2)*(1.-smoothstep(.3,1.,fw.y));diffuseColor.rgb=vec3(.66,.68,.69)*(.9+.12*cnN(p*.3))*(1.-.3*j);}' }),
    gill: lib.mat({ color: 0x123044, roughness: 0.15, metalness: 0.4, emissive: 0x0a3f7a, emissiveIntensity: 0.06 }), glass: lib.facade({ floor: 5.2, bay: 1.8, spandrel: 0.04, frame: [0.12, 0.08], glass: 0x3c6a80, wall: 0x9aa2a6, litRatio: 0.95, litColor: 0x9fd0ff, base: 6, seed: 8 }), white: lib.mat({ color: 0xe2e4e3, roughness: 0.45 }), dark: lib.mat({ color: 0x25292c, roughness: 0.7 }) };
  return M;
}
function shell(b, n) {
  b.prism('skin', MAIN, 5, 16.4, { cap: false }); b.prism('skin', DOCK, 6, 15.2, { cap: 'roof' });
  const nx = 0.96, nz = -0.28, d = MAIN.map(p => p[0] * nx + p[1] * nz), a = Math.min(...d), w = (Math.max(...d) - a) / n;                  // shark-gill roof: overlapping tilted blades
  for (let i = 0; i < n; i++) { const lo = a + w * i, P = clip(clip(MAIN, nx, nz, lo), -nx, -nz, -(lo + w * 1.0)); if (P.length > 2) plate(b, 'roof', 'gill', P, 16.4, (x, z) => 18.5 - 1.9 * (x * nx + z * nz - lo) / w); }
  b.prism('glass', ENTRY.map(p => [p[0] + (p[0] < -20 ? 2.2 : 0), p[1] - (p[1] > 30 ? 2.6 : 0)]), 5, 18.6, { cap: false }); plate(b, 'roof', 'white', ENTRY, 18.4, (x, z) => 20.4 + (x + 45) * 0.045); b.cap('white', ENTRY, 18.4, null, true);
  for (const [k, o] of [[0, 0], [1, 3], [2, 6]]) { const p = [ENTRY[5], ENTRY[4]], t = 0.12 + k * 0.3, x = p[0][0] + (p[1][0] - p[0][0]) * t, z = p[0][1] + (p[1][1] - p[0][1]) * t; b.beam('white', [x + 1.5, 5, z - 1.5], [x - 1.6, 18.6, z + 1.6], 0.9, 0.45); }
}
export default { id: 'ripleys-aquarium', name: "Ripley's Aquarium of Canada", x: OX, z: OZ, y: 0, near: 1000, far: 12000, footprint: FOOT,
  info: { built: '2013', architect: 'B+H Architects', height: 13, text: 'Canada\'s largest indoor aquarium, with 5.7 million litres of water and a 97 m moving walkway through the shark lagoon.' }, solids: [{ poly: FOOT, y0: 0, y1: 17.5 }],
  build(lib, ctx) { const b = new lib.MeshBuilder(); shell(b, 11);
    for (const [x, z, w, h, e] of [[100, -18, 9, 3, 6], [103, -8, 6, 2.4, 5], [94, -14, 5, 2.6, 5]]) b.box('dark', x - OX, 17, z - OZ, w, h, e, 0.285);
    b.at(31 - OX, 0, 53 - OZ, -Math.PI / 4 + 0.04, 1, () => { for (const x of [-4, -1.3, 1.3, 4]) b.box('dark', x, 5, 1, 2.3, 3.6, 0.3); b.box('white', 0, 9.2, 2.2, 13, 0.35, 3.4); });
    const g = b.build(mats(ctx, lib)); const c = document.createElement('canvas'); c.width = 1024; c.height = 128; const q = c.getContext('2d'); q.fillStyle = '#fff'; q.font = '600 88px "Helvetica Neue",Arial,sans-serif'; q.textAlign = 'center'; q.textBaseline = 'middle'; q.fillText("RIPLEY'S AQUARIUM OF CANADA", 512, 66, 1000);
    const T = lib.THREE, t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; const m = ctx.materials.register(new T.MeshStandardMaterial({ map: t, transparent: true, alphaTest: 0.2, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.4 })), s = new T.Mesh(new T.PlaneGeometry(22, 2.75), m); s.position.set(53.2 - OX, 19.4, 53.55 - OZ + 0.35); s.rotation.y = 0.36; g.add(s); return g; },
  buildFar(lib, ctx) { const b = new lib.MeshBuilder(); shell(b, 5); return b.build(mats(ctx, lib)); } };
