// The edge of the map: the ONE definition of where the city ends, how the mist in front of that edge looks, and where the player is turned back.
// The city is a box of tiles (RANGE in util.js) with rounded corners. From MIST metres inside it a bank of mist rises to 60-200 m; at the edge itself nothing can be seen through it.
// JS: edgeDist(x, z), inside(x, z, margin), mistAt(x, y, z), edgeUniforms (the sky module carries them, so that everything with haze has them). GLSL twin: EDGE_GLSL.
import { RANGE, TILE, clamp } from './util.js';
export const EDGE = { x0: RANGE.tx0 * TILE, x1: (RANGE.tx1 + 1) * TILE, z0: RANGE.tz0 * TILE, z1: (RANGE.tz1 + 1) * TILE, r: 450 };
/** the bank of mist starts this far inside; it closes around you from THICK; at TURN the player is taken back */
export const MIST = 250, THICK = 200, TURN = 50;
const cx = (EDGE.x0 + EDGE.x1) / 2, cz = (EDGE.z0 + EDGE.z1) / 2, hx = (EDGE.x1 - EDGE.x0) / 2, hz = (EDGE.z1 - EDGE.z0) / 2, R = EDGE.r;
/** metres to the edge of the map: + inside, - outside */
export function edgeDist(x, z) { const a = Math.abs(x - cx) - hx + R, b = Math.abs(z - cz) - hz + R; return R - (a > 0 && b > 0 ? Math.hypot(a, b) : Math.max(a, b)); }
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

const f = (v) => { const s = String(+v.toFixed(7)); return s.includes('.') ? s : s + '.'; };
/** edgeIn: twin of edgeDist. edgeTop: height of the mist above the land. edgeClear: what the bank leaves of a point seen from dist metres away (1 = no mist).
 *  Over the open lake (south) the bank starts further in, because water shows a hard line sooner than streets do. Almost every fragment leaves edgeClear at the first test. */
export const EDGE_GLSL = /* glsl */`
#ifndef EDGE_GLSL
#define EDGE_GLSL
uniform vec4 uMist;
float edgeIn(vec2 p){ vec2 q=abs(p-vec2(${f(cx)},${f(cz)}))-vec2(${f(hx - R)},${f(hz - R)}); return ${f(R)}-length(max(q,0.))-min(max(q.x,q.y),0.); }
float edgeTop(vec2 p){ return 122.+40.*sin(p.x*.0083+2.1*sin(p.y*.0047)+uMist.z)+24.*sin(p.y*.0131-p.x*.0067-uMist.z*2.); }
float edgeLand(float z){ return -.017*min(z,0.); }
float edgeClear(vec3 w,float dist){ float d=edgeIn(w.xz),b=${f(MIST)}+max(w.z-${f(EDGE.z1 - 520)},0.)*.6; if(d>b) return 1.; float c=min(1.-d/b,1.2),e=edgeTop(w.xz),m=clamp(c*(.82+e*.0031)-(w.y-edgeLand(w.z))/e,0.,1.); return 1.-m*m*(3.-2.*m)*(1.-exp(-dist*(.012+.03*c*c))); }
#endif
`;
