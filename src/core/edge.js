// The edge of the map: the ONE definition of where the city ends, how the mist in front of that edge looks, and where the player is turned back.
// The area that is loaded (core/area.js) is two boxes with rounded corners laid along the street grid (17 degrees off north). From MIST metres inside the edge a bank of mist rises to 60-200 m; at the edge itself nothing can be seen through it.
// JS: edgeDist(x, z), inside(x, z, margin), mistAt(x, y, z), edgeUniforms (the sky module carries them, so that everything with haze has them). GLSL twin: EDGE_GLSL.
import { clamp } from './util.js';
import { AREA } from './area.js';
const TILT = 17 * Math.PI / 180, C = Math.cos(TILT), S = Math.sin(TILT), V1 = AREA.boxes[0][3];
/** u0, u1, v0, v1, corner radius. u: metres along the east-west streets, v: down the north-south ones, from the CN Tower. They overlap by more than MIST, so that the larger of the two distances is the one to the outline */
const BOX = AREA.boxes.map(([u0, u1, v0, v1, r]) => ({ cu: (u0 + u1) / 2, cv: (v0 + v1) / 2, hu: (u1 - u0) / 2, hv: (v1 - v0) / 2, r }));
/** street-grid coordinates of a world point, and back */
export const toGrid = (x, z) => [x * C - z * S, x * S + z * C], fromGrid = (u, v) => [u * C + v * S, v * C - u * S];
/** the smallest upright box around the map */
export const EDGE = BOX.reduce((e, b) => { const ex = (b.hu - b.r) * C + (b.hv - b.r) * S + b.r, ez = (b.hu - b.r) * S + (b.hv - b.r) * C + b.r, [x, z] = fromGrid(b.cu, b.cv); return { x0: Math.min(e.x0, x - ex), x1: Math.max(e.x1, x + ex), z0: Math.min(e.z0, z - ez), z1: Math.max(e.z1, z + ez) }; }, { x0: 1e9, x1: -1e9, z0: 1e9, z1: -1e9 });
/** the bank of mist starts this far inside; it closes around you from THICK; at TURN the player is taken back */
export const MIST = AREA.mist, THICK = AREA.thick, TURN = AREA.turn;
/** metres to the edge of the map: + inside, - outside */
export function edgeDist(x, z) { const u = x * C - z * S, v = x * S + z * C; let m = -1e9; for (const k of BOX) { const a = Math.abs(u - k.cu) - k.hu + k.r, b = Math.abs(v - k.cv) - k.hv + k.r, d = k.r - (a > 0 && b > 0 ? Math.hypot(a, b) : Math.max(a, b)); if (d > m) m = d; } return m; }
/** true when the point is on the map and at least margin metres from its edge */
export const inside = (x, z, margin = 0) => edgeDist(x, z) >= margin;
/** unit vector pointing away from the map at a point near its edge */
export function outward(x, z) { const h = 8, a = edgeDist(x - h, z) - edgeDist(x + h, z), b = edgeDist(x, z - h) - edgeDist(x, z + h), l = Math.hypot(a, b) || 1; return [a / l, b / l]; }
/** nearest point at least margin metres inside: [x, z] */
export function pullIn(x, z, margin = 0) { for (let i = 0; i < 6; i++) { const d = margin - edgeDist(x, z); if (d <= 1e-3) break; const [a, b] = outward(x, z); x -= a * d; z -= b * d; } return [x, z]; }

/** uMist: extinction per metre of the mist around the camera, optical depth of a whole-screen fade (player crossing the edge), slow drift, 1 = open sky .. 0 = closed (sky module) */
export const edgeUniforms = { uMist: { value: { x: 0, y: 0, z: 0, w: 0 } } };
/** 0..1: the fade to white asked for by the player module */
export const fade = { value: 0 };
export function updateMist(cam, t) { const u = edgeUniforms.uMist.value, c = clamp(1 - (edgeDist(cam.x, cam.z) - 15) / (THICK - 15)); u.x = 0.04 * c * c * c * (1 - clamp((cam.y - 110) / 80)); /* the bank is 60-190 m high: above it the air is clear */ const f = clamp(fade.value); u.y = f >= 0.999 ? 40 : -Math.log(1 - f); u.z = (t * 0.012) % 6283.1853; }

export const glf = (v) => { const s = String(+v.toFixed(7)); return s.includes('.') ? s : s + '.'; };
const f = glf;
const boxIn = (k) => `edgeBox(g,vec2(${f(k.cu)},${f(k.cv)}),vec2(${f(k.hu - k.r)},${f(k.hv - k.r)}),${f(k.r)})`, slab = (k) => `edgeSlab(o,d,vec2(${f(k.cu)},${f(k.cv)}),vec2(${f(k.hu)},${f(k.hv)})-m)`;
/** edgeIn: twin of edgeDist. edgeTop: height of the mist above the land. edgeClear: what the bank leaves of a point seen from dist metres away (1 = no mist).
 *  Over the open lake (south) the bank starts further in, because water shows a hard line sooner than streets do. Almost every fragment leaves edgeClear at the first test. */
export const EDGE_GLSL = /* glsl */`
#ifndef EDGE_GLSL
#define EDGE_GLSL
uniform vec4 uMist;
vec2 edgeUV(vec2 p){ return vec2(${f(C)}*p.x-${f(S)}*p.y,${f(S)}*p.x+${f(C)}*p.y); }
float edgeBox(vec2 g,vec2 c,vec2 h,float r){ vec2 q=abs(g-c)-h; return r-length(max(q,0.))-min(max(q.x,q.y),0.); }
float edgeIn(vec2 p){ vec2 g=edgeUV(p); return max(${boxIn(BOX[0])},${boxIn(BOX[1])}); }
vec2 edgeSlab(vec2 o,vec2 d,vec2 c,vec2 h){ vec2 k=1./mix(vec2(1e-5),abs(d),step(1e-5,abs(d))),s=(c-o)*sign(d)*k,a=s-h*k,b=s+h*k; return vec2(max(a.x,a.y),min(b.x,b.y)); }
/* from grid position o along d: how far to the line m metres inside the edge */
float edgeRay(vec2 o,vec2 d,float m){ vec2 a=${slab(BOX[0])},b=${slab(BOX[1])}; float t=0.; if(a.x<=0.&&a.y>0.) t=a.y; if(b.x<=t&&b.y>t) t=b.y; if(a.x<=t&&a.y>t) t=a.y; return t; }
float edgeTop(vec2 p){ return 122.+40.*sin(p.x*.0083+2.1*sin(p.y*.0047)+uMist.z)+24.*sin(p.y*.0131-p.x*.0067-uMist.z*2.); }
float edgeLand(float z){ return -.017*min(z,0.); }
float edgeClear(vec3 w,float dist){ float d=edgeIn(w.xz),b=${f(MIST)}+max(edgeUV(w.xz).y-${f(AREA.lake ? V1 - 420 : 1e6)},0.)*.6; if(d>b) return 1.; float c=min(1.-d/b,1.2),e=edgeTop(w.xz),m=clamp(c*(.82+e*.0031)-(w.y-edgeLand(w.z))/e,0.,1.); return 1.-m*m*(3.-2.*m)*(1.-exp(-dist*(.012+.03*c*c))); }
#endif
`;
