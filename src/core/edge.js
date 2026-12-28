// The edge of the map: the ONE definition of where the city ends, how the mist in front of that edge looks, and where the player is turned back.
// The city is a box laid along the street grid (17 degrees off north) with rounded corners: Kensington to just past Yonge, College to the harbour. From MIST metres inside it
// a bank of mist rises to 60-200 m; at the edge itself nothing can be seen through it.
// JS: edgeDist(x, z), inside(x, z, margin), mistAt(x, y, z), edgeUniforms (the sky module carries them, so that everything with haze has them). GLSL twin: EDGE_GLSL.
import { clamp } from './util.js';
const TILT = 17 * Math.PI / 180, C = Math.cos(TILT), S = Math.sin(TILT), U0 = -1150, U1 = 1400, V0 = -2250, V1 = 920, R = 450;   // u: metres along the east-west streets, v: down the north-south ones, from the CN Tower
const cu = (U0 + U1) / 2, cv = (V0 + V1) / 2, hu = (U1 - U0) / 2, hv = (V1 - V0) / 2;
/** street-grid coordinates of a world point, and back */
export const toGrid = (x, z) => [x * C - z * S, x * S + z * C], fromGrid = (u, v) => [u * C + v * S, v * C - u * S];
/** the smallest upright box around the map; its four straight sides as [middle, outward] in grid coordinates are SIDES */
const ex = (hu - R) * C + (hv - R) * S + R, ez = (hu - R) * S + (hv - R) * C + R, [mx, mz] = fromGrid(cu, cv);
export const EDGE = { x0: mx - ex, x1: mx + ex, z0: mz - ez, z1: mz + ez, r: R, tilt: TILT }, SIDES = [[1, 0, U1], [-1, 0, -U0], [0, 1, V1], [0, -1, -V0]];
/** the bank of mist starts this far inside; it closes around you from THICK; at TURN the player is taken back */
export const MIST = 250, THICK = 200, TURN = 50;
/** metres to the edge of the map: + inside, - outside */
export function edgeDist(x, z) { const a = Math.abs(x * C - z * S - cu) - hu + R, b = Math.abs(x * S + z * C - cv) - hv + R; return R - (a > 0 && b > 0 ? Math.hypot(a, b) : Math.max(a, b)); }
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
export function updateMist(cam, t) { const u = edgeUniforms.uMist.value, c = clamp(1 - (edgeDist(cam.x, cam.z) - 15) / (THICK - 15)); u.x = 0.04 * c * c * c; const f = clamp(fade.value); u.y = f >= 0.999 ? 40 : -Math.log(1 - f); u.z = (t * 0.012) % 6283.1853; }

export const glf = (v) => { const s = String(+v.toFixed(7)); return s.includes('.') ? s : s + '.'; };
const f = glf;
/** inside of the four sides by m metres, along a ray from grid position o towards d: how far to the edge (GLSL) */
export const EDGE_RAY = (o, d, m) => `max(min((${f(hu - m)}-(${o}.x-(${f(cu)}))*sign(${d}.x))/max(abs(${d}.x),1e-5),(${f(hv - m)}-(${o}.y-(${f(cv)}))*sign(${d}.y))/max(abs(${d}.y),1e-5)),0.)`;
/** edgeIn: twin of edgeDist. edgeTop: height of the mist above the land. edgeClear: what the bank leaves of a point seen from dist metres away (1 = no mist).
 *  Over the open lake (south) the bank starts further in, because water shows a hard line sooner than streets do. Almost every fragment leaves edgeClear at the first test. */
export const EDGE_GLSL = /* glsl */`
#ifndef EDGE_GLSL
#define EDGE_GLSL
uniform vec4 uMist;
vec2 edgeUV(vec2 p){ return vec2(${f(C)}*p.x-${f(S)}*p.y,${f(S)}*p.x+${f(C)}*p.y); }
float edgeIn(vec2 p){ vec2 q=abs(edgeUV(p)-vec2(${f(cu)},${f(cv)}))-vec2(${f(hu - R)},${f(hv - R)}); return ${f(R)}-length(max(q,0.))-min(max(q.x,q.y),0.); }
float edgeTop(vec2 p){ return 122.+40.*sin(p.x*.0083+2.1*sin(p.y*.0047)+uMist.z)+24.*sin(p.y*.0131-p.x*.0067-uMist.z*2.); }
float edgeLand(float z){ return -.017*min(z,0.); }
float edgeClear(vec3 w,float dist){ float d=edgeIn(w.xz),b=${f(MIST)}+max(edgeUV(w.xz).y-${f(V1 - 420)},0.)*.6; if(d>b) return 1.; float c=min(1.-d/b,1.2),e=edgeTop(w.xz),m=clamp(c*(.82+e*.0031)-(w.y-edgeLand(w.z))/e,0.,1.); return 1.-m*m*(3.-2.*m)*(1.-exp(-dist*(.012+.03*c*c))); }
#endif
`;
