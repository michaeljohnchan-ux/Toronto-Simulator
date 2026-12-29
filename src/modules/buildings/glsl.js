// Shared facade GLSL: texture-array walls, window/shopfront/door openings with analytic recess, interior mapping, glass, roofs, and reflections
// of the real city (height-map march). Used by the merged building tiles (vertex attributes) and by createFacade() (uniforms).
import { K, F, LAYERS, GLASS, FRAME, GRID } from './consts.js';
const lin = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const v3 = (h) => `vec3(${lin(h >> 16 & 255).toFixed(4)},${lin(h >> 8 & 255).toFixed(4)},${lin(h & 255).toFixed(4)})`;
const defs = [...Object.entries(K).map(([k, v]) => `#define K_${k} ${v}`), ...Object.entries(F).map(([k, v]) => `#define F_${k} ${v}`), `#define NLAYER ${LAYERS.length}`].join('\n');

export const PARS = /* glsl */`
${defs}
precision highp sampler2DArray;
uniform sampler2DArray bTexC, bTexN; uniform vec4 bLay[NLAYER];   // xyz = 1/mean colour (linear), w = 1/metres
uniform sampler2D bCity; uniform vec4 bCityO; uniform vec4 bOpt; uniform float bOwnAo;   // bCityO: origin a,b, 1/size, valid ; bOpt: x interiors, y reflection steps, z night gain, w hour
uniform float uNight, uTime, uWet, uSnow; uniform vec3 uSunDir, uSkyColor, uHorizonColor;
const vec3 bGlassT[${GLASS.length}] = vec3[](${GLASS.map(g => v3(g[1])).join(',')});
const vec3 bGlassR[${GLASS.length}] = vec3[](${GLASS.map(g => v3(g[2])).join(',')});
const float bGlassF[${GLASS.length}] = float[](${GLASS.map(g => g[3].toFixed(3)).join(',')});
const vec3 bFrameC[${FRAME.length}] = vec3[](${FRAME.map(v3).join(',')});
const vec3 bDoorC[9] = vec3[](${[0x76201e, 0x223a2e, 0x1c2a4a, 0x181819, 0x8e623a, 0xe4e0d6, 0x481a30, 0x3c5460, 0xb03c28].map(v3).join(',')});

// ---- surface state (written by bSurface / bFacade)
vec3 gAlb, gN, gEmit, gRefl; float gRough, gMetal, gAo, gGlass, gF0, gShade, gLodW;
// ---- inputs
vec3 bGT, bGR, bFC, bLamp = vec3(1., .86, .66); float bGF, bRat = -1., bHw = .032;
vec3 bP, bNg, bT, bB, bV; vec2 bUv, bC, bCS, bFw, bPx; vec4 bWr; int bK, bLy, bFl; float bSd; vec3 bTint; int bFrI, bGlI;

float bh(uint x) { x ^= x >> 16; x *= 0x7feb352du; x ^= x >> 15; x *= 0x846ca68bu; x ^= x >> 16; return float(x) * 2.3283064e-10; }
float bh1(float a) { return bh(uint(int(floor(a)) + 32768)); }
float bh2(vec2 a) { ivec2 i = ivec2(floor(a)) + 32768; return bh(uint(i.x) * 0x9E3779B1u ^ uint(i.y) * 0x85EBCA77u); }
float bh3(vec2 a, float b) { ivec2 i = ivec2(floor(a)) + 32768; return bh(uint(i.x) * 0x9E3779B1u ^ uint(i.y) * 0x85EBCA77u ^ uint(int(floor(b)) + 32768) * 0xC2B2AE3Du); }
float bnoise(vec2 p) { vec2 i = floor(p), f = p - i; f = f * f * (3. - 2. * f); return mix(mix(bh2(i), bh2(i + vec2(1, 0)), f.x), mix(bh2(i + vec2(0, 1)), bh2(i + 1.), f.x), f.y); }
float bfbm(vec2 p) { return bnoise(p) * .55 + bnoise(p * 2.13 + 7.3) * .3 + bnoise(p * 4.7 + 3.1) * .15; }
/** exact box-filtered coverage of the periodic pulse [a,b] (period 1): never aliases */
float bcov(float x, float w, float a, float b) { vec2 e = vec2(x - w * .5, x + w * .5), i = floor(e), f = e - i, I = i * (b - a) + clamp(f - a, 0., b - a); return clamp((I.y - I.x) / w, 0., 1.); }
/** anti-aliased line of half width hw at distance d */
float bline(float d, float hw, float px) { float w = max(hw, px * .5); return clamp((w - abs(d)) / px + .5, 0., 1.) * min(1., hw / (px * .5)); }
float bstep(float e, float x, float px) { return clamp((x - e) / px + .5, 0., 1.); }
float bbox(vec2 p, vec2 a, vec2 b, float px) { return bstep(a.x, p.x, px) * bstep(p.x, b.x, px) * bstep(a.y, p.y, px) * bstep(p.y, b.y, px); }

vec3 bNt;   // tangent-space normal accumulated by the wall layer
void bWall(int ly, vec2 uv, vec3 tint, float k) {
  float s = bLay[ly].w; vec2 q = uv * s, dx = dFdx(bUv) * s, dy = dFdy(bUv) * s; vec4 c = textureGrad(bTexC, vec3(q, float(ly)), dx, dy), n = textureGrad(bTexN, vec3(q, float(ly)), dx, dy);
  vec3 r = c.rgb * bLay[ly].xyz; r = mix(vec3(dot(r, vec3(.333))), r, .55); if (ly < 3) { float l = dot(tint, vec3(.3, .55, .15)); tint = mix(vec3(l), tint, .66) * vec3(1., .985, .93); } gAlb = tint * clamp(r, 0., 2.6); gRough = c.a; gMetal = n.a * step(9.5, float(ly)) * step(float(ly), 11.5) * .55; gAo = mix(1., n.b, .9); bNt = vec3((n.xy * 2. - 1.) * k, 1.);
}
float bLit(vec2 room, float ratio) { return step(1. - ratio, bh3(room, bSd + 11.)); }
float bHomeRatio() { float h = bOpt.w; return h < 5. ? .07 : h < 8. ? .28 : h < 17. ? .16 : h < 22.6 ? .28 : h < 23.6 ? .25 : .13; }
float bOfficeRatio() { float h = bOpt.w; if (bRat >= 0.) return bRat * (h < 5. ? .3 : h < 7.5 ? .8 : h < 18.5 ? 1.6 : h < 23. ? (bRat > .84 ? 1. : .62) : .4); return h < 5. ? .1 : h < 7.5 ? .3 : h < 18.5 ? .8 : h < 20. ? .5 : h < 23. ? .3 : .17; }
vec3 bWarm(float r) { return r < .55 ? vec3(1., .69, .38) : r < .8 ? vec3(1., .8, .56) : r < .93 ? vec3(1., .93, .82) : vec3(.72, .84, 1.); }

/** interior mapping. p = point on glass in the room (m), d = view ray (x right, y up, z inwards), sz = room size, id = room id. returns reflective albedo in rgb, light level in a (applied by caller) */
vec4 bRoom(vec3 p, vec3 d, vec3 sz, float id, int mode, float lit, float px) {
  vec3 t3 = vec3(d.x > 0. ? (sz.x - p.x) / d.x : -p.x / min(d.x, -1e-4), d.y > 0. ? (sz.y - p.y) / d.y : -p.y / min(d.y, -1e-4), (sz.z - p.z) / max(d.z, 1e-3)); float t = min(t3.x, min(t3.y, t3.z)); vec3 h = p + d * t; vec3 c; float a = 1.;
  float h0 = bh1(id), h1 = bh1(id + 71.), h2 = bh1(id + 137.); vec3 wall = mode == 1 ? mix(vec3(.62, .6, .56), vec3(.5, .52, .54), h0) : h0 < .5 ? vec3(.7, .65, .57) : h0 < .75 ? vec3(.62, .62, .59) : h0 < .92 ? vec3(.62, .54, .45) : vec3(.5, .52, .56);
  if (t == t3.y) { if (d.y > 0.) { c = vec3(.78); if (mode == 1) { vec2 g = fract(h.xz / vec2(2.4, 3.) + .1); float l = step(.28, g.x) * step(g.x, .72) * step(.3, g.y) * step(g.y, .5); c = mix(c, vec3(1.), l); a += l * 5.; } else { float l = length(h.xz - sz.xz * .5); a += smoothstep(.32, .2, l) * 4.; } }
    else c = mode == 1 ? mix(vec3(.2, .22, .25), vec3(.34, .31, .27), h1) : mode == 2 ? vec3(.42, .37, .31) : mix(vec3(.4, .26, .15), vec3(.3, .28, .27), step(.6, h1)); }
  else { c = wall; float w = t == t3.x ? h.z : h.x; if (t == t3.x) c *= .82; if (mode == 0) { float w2 = w + h1 * 1.7, f = fract(w2 / 1.7) * 1.7; float pic = step(.35, f) * step(f, 1.25) * step(1.35, h.y) * step(h.y, 2.05); c = mix(c, mix(vec3(.12, .1, .08), vec3(bh2(vec2(id, floor(w2 / 1.7))), h2, h1) * .6 + .1, step(.41, f) * step(f, 1.19) * step(1.42, h.y) * step(h.y, 1.98)), pic * .9); }
    else if (mode == 1) { float f = fract(w / 1.2 + h2); c *= .9 + .1 * step(.03, f); if (h1 > .5) c = mix(c, vec3(.3, .22, .15), step(h.y, 2.1) * step(.1, fract(w / 3.7 + h0)) * step(fract(w / 3.7 + h0), .35)); }
    else { float sh = step(.12, fract(h.y / .42)); vec2 it = floor(vec2(w / .16, h.y / .42)); vec3 goods = vec3(bh3(it, id), bh3(it + 9., id), bh3(it + 27., id)); goods = mix(vec3(dot(goods, vec3(.33))) * vec3(1.1, 1., .86), goods, .22) * .6 + .1; c = mix(vec3(.55), goods, sh * step(h.y, 2.4) * step(.12, bh3(it + 51., id))); } c *= .72 + .28 * smoothstep(0., .5, h.y); }
  // furniture: two silhouette planes
  for (int k = 0; k < 2; k++) { float zf = mode == 1 ? 1.5 + float(k) * 2.6 : mode == 2 ? .9 + float(k) * 2.3 : 1.1 + float(k) * 1.4; float tf = (zf - p.z) / max(d.z, 1e-3); if (tf > t || zf > sz.z) continue; vec3 q = p + d * tf; float m = 0., u = q.x + h0 * 5. + float(k) * 1.37; vec3 fc = vec3(.1); float e = max(px * 1.5, .012);
    if (mode == 1) { float f = fract(u / 1.9) * 1.9, r = bh2(vec2(floor(u / 1.9), id + float(k))); m = bbox(vec2(f, q.y), vec2(.1, .0), vec2(1.8, .74), e) * .9; fc = mix(vec3(.32, .29, .25), vec3(.5), r); float mo = bbox(vec2(f, q.y), vec2(.55, .86), vec2(1.15, 1.24), e); fc = mix(fc, mix(vec3(.03), vec3(.35, .45, .6), step(.6, r) * .8), mo); m = max(m, mo); float ch = bbox(vec2(f, q.y), vec2(1.2, .4), vec2(1.62, 1.12), e); fc = mix(fc, vec3(.05), ch * step(.3, r)); m = max(m, ch * step(.3, r)); }
    else if (mode == 2) { float f = fract(u / 1.35) * 1.35, r = bh2(vec2(floor(u / 1.35), id + float(k) * 3.)); float hh = .8 + r * .75; m = bbox(vec2(f, q.y), vec2(.12, 0.), vec2(1.15, hh), e) * step(.25, r); fc = mix(vec3(.3, .25, .2), vec3(.16 + r * .5, .2 + bh1(r * 991.) * .3, .18 + bh1(r * 577.) * .3), .4); float man = bbox(vec2(f, q.y), vec2(.45, .3), vec2(.85, 1.45), e) + bbox(vec2(f, q.y), vec2(.56, 1.5), vec2(.74, 1.74), e); if (r > .78) { m = min(1., man); fc = vec3(r - .7, .12, bh1(r * 333.) * .3); } fc *= .8 + .4 * bh2(floor(vec2(q.x, q.y) / .14)); }
    else { float f = fract(u / 2.6) * 2.6, r = bh2(vec2(floor(u / 2.6), id + float(k) * 5.)); float sofa = max(bbox(vec2(f, q.y), vec2(.2, 0.), vec2(1.9, .45), e), bbox(vec2(f, q.y), vec2(.25, .4), vec2(1.85, .82), e)); float lamp = max(bbox(vec2(f, q.y), vec2(2.18, 0.), vec2(2.22, 1.3), e), bbox(vec2(f, q.y), vec2(2.02, 1.28), vec2(2.38, 1.58), e)); m = max(sofa * step(.25, r), lamp * step(.45, bh1(r * 431.))); fc = mix(vec3(.12, .13, .16), vec3(.42, .33, .26), bh1(r * 917.)); if (lamp > .5 && r < 2.) { fc = vec3(.85, .75, .6); a += 3. * step(1.28, q.y) * step(.45, bh1(r * 431.)); } }
    if (m > .3) { c = mix(c, fc, m); h = q; if (k == 0) break; } }
  float z = h.z; return vec4(c, a * mix(exp(-z * .32), .55 + .45 * exp(-z * .12), lit));
}

// ---- reflections of the real city ------------------------------------------------------------
vec3 bSky(vec3 d) { float e = clamp(d.y, 0., 1.); return mix(uHorizonColor, uSkyColor, 1. - pow(1. - e, 3.)); }
const vec2 bG = vec2(${GRID[0]}, ${GRID[1]});
vec2 bToG(vec2 p) { return vec2(p.x * bG.x + p.y * bG.y, -p.x * bG.y + p.y * bG.x); }
float bCityH(vec2 g) { vec2 u = (g - bCityO.xy) * bCityO.z; if (u.x < 0. || u.y < 0. || u.x > 1. || u.y > 1.) return -100.; float a = textureLod(bCity, u, 0.).a; return a * a * 640.; }
/** sky visibility of a facade point from the surrounding buildings: canyon ambient occlusion */
float bCanyon(vec3 p, vec3 n) { if (bCityO.w < .5) return 1.; vec2 g = bToG(p.xz), m = bToG(n.xz), s = vec2(-m.y, m.x); float occ = 0.; for (int i = 0; i < 5; i++) { float d = 7. * exp2(float(i) * .95), o = (mod(float(i), 2.) - .5) * d * .7; float h = bCityH(g + m * d + s * o); occ = max(occ, (h - p.y) / length(vec2(d, o))); } occ = max(occ, 0.); float e = occ / sqrt(1. + occ * occ); return mix(1., 1. - e * .8, abs(n.y) < .5 ? 1. : .5); }
/** march the reflected ray through the height map. rgb = reflectance colour of what was hit, a = kind: 0 sky, 1 building, 2 ground ; bHitN = normal, bHitE = emissive */
vec3 bHitN; float bHitE;
vec4 bTrace(vec3 ro, vec3 rd, float yg) {
  bHitE = 0.; bHitN = vec3(0, 1, 0); if (bCityO.w < .5) return vec4(0.); vec3 o = vec3(bToG(ro.xz), ro.y).xzy, d = vec3(bToG(rd.xz), rd.y).xzy; float hl = length(d.xz); if (hl < .05) return vec4(0.); int N = int(bOpt.y); float t = 2.5 / hl, tp = 0., tg = d.y < -.001 ? (o.y - yg) / -d.y : 1e6, k = 1. + 7. / float(N); bool hit = false;
  for (int i = 0; i < 40; i++) { if (i >= N) break; if (t > tg) break; vec3 p = o + d * t; if (p.y > 330.) break; if (bCityH(p.xz) > p.y) { hit = true; break; } tp = t; t = t * k + 1.6; }
  if (!hit) return t >= tg ? vec4(.16, .16, .165, 2.) : vec4(0.);
  float a = tp, b = t; for (int i = 0; i < 6; i++) { float m = (a + b) * .5; vec3 p = o + d * m; if (bCityH(p.xz) > p.y) b = m; else a = m; }
  if (b > tg) return vec4(.16, .16, .165, 2.); vec3 p = o + d * b; vec2 u = (p.xz - bCityO.xy) * bCityO.z; vec4 c = textureLod(bCity, u, 0.); float H = c.a * c.a * 640.; vec3 alb = c.rgb * c.rgb; vec2 q = sign(d.xz) * 2.2; bool xf = bCityH(p.xz - vec2(q.x, 0.)) < p.y; float top = step(H - 1.2, p.y);
  vec2 gn = xf ? vec2(-sign(d.x), 0.) : vec2(0., -sign(d.z)); bHitN = vec3(gn.x * bG.x - gn.y * bG.y, 0., gn.x * bG.y + gn.y * bG.x); if (top > .5 && d.y < 0.) { bHitN = vec3(0, 1, 0); return vec4(alb * .7, 1.); }
  float uu = xf ? p.z : p.x, w = b * .004 + .05; vec2 cs = H > 60. ? vec2(1.9, 3.8) : vec2(2.7, 3.2); vec2 cc = vec2(uu, p.y) / cs; float win = bcov(cc.x, max(w / cs.x, .02), .14, .86) * bcov(cc.y, max(w / cs.y, .02), .22, .82); vec2 id = floor(cc); float lod = smoothstep(.4, 1.2, w); vec3 wc = vec3(.12, .15, .18) + .08 * bh2(id); alb = mix(alb, wc, win); bHitE = win * mix(step(.68, bh2(id + 5.)), .32, lod) * .8; return vec4(alb, 1.);
}
`;

export const SURFACE = /* glsl */`
float mode2(int K) { return K == K_SHOP || K == K_LOBBY ? .22 : .24; }
/** glass seen from outside at tangent-space point q (metres inside a pane rect ws), tint index and interior mode. px = metres per pixel */
void bGlassAt(vec2 q, vec2 ws, vec2 pane, vec3 vt, float px, vec3 room, vec3 rp, float rid, int mode, float lit, vec3 lampC, float blind, vec3 blindC, float lod) {
  vec3 tr = bGT; float h1 = bh3(pane, bSd + 3.), h2 = bh3(pane, bSd + 17.); vec2 tilt = (vec2(h1, h2) - .5) * (mode == 1 ? .03 : .034) + (q / max(ws, vec2(.1)) - .5) * vec2(.006, .009); tilt += (vec2(bnoise(q * 1.1 + pane * 7.), bnoise(q * 1.1 + pane * 7. + 31.)) - .5) * .016; tilt *= 1. - .4 * lod; bNt = vec3(tilt, 1.);
  vec3 c; float lv; vec3 em = vec3(0.); float day = .4;
  if (blind > .5) { c = blindC; lv = .55; day *= mix(.62, .3, uNight); em = blindC * lampC * .34 * lit; }
  else if (bOpt.x > .5 && lod < .98) { vec3 d = normalize(vec3(vt.xy, max(-vt.z, .12))); vec4 r = bRoom(rp, d, room, rid, mode, lit, px); vec3 avg = mode == 2 ? vec3(.4, .36, .32) : vec3(.36, .34, .31); c = mix(r.rgb, avg, lod); lv = mix(r.a, .5, lod) ; em = mix(c, vec3(.5), .45) * lampC * lit * mix(min(r.a, 5.), .8, lod) * .62; day *= clamp(lv, .1, .9); }
  else { c = vec3(.3, .28, .25); lv = .3; day = .1; em = c * lampC * lit * .7; }
  gAlb = c * tr * day; gEmit += em * mix(tr, vec3(.85), .7); gRough = .05; gMetal = 0.; gGlass = 1.; gF0 = bGF; gRefl = bGR; gAo = 1.;
}
void bFrame(vec3 col, float m) { gAlb = mix(gAlb, col, m); gRough = mix(gRough, .42, m); gGlass *= 1. - m; gEmit *= 1. - m; gMetal *= 1. - m; bNt = mix(bNt, vec3(0, 0, 1), m); }
void bWallWeather(float ground) {   // large-scale tone, water streaks, ground splash
  float px = max(bPx.x, bPx.y); float m = bfbm(bUv * vec2(.21, .13) + bSd); gAlb *= .88 + .24 * m; float s = bnoise(vec2(bUv.x * 1.7 + bSd, bUv.y * .07)) * bnoise(vec2(bUv.x * 6.3, bUv.y * .16 + bSd)); gAlb *= 1. - .34 * smoothstep(.28, .75, s) * ((bFl & F_AGED) != 0 ? 1.2 : .7); if (ground > .5) { float g = exp(-max(bUv.y, 0.) * 1.6); gAlb *= 1. - .34 * g * (.6 + .4 * bnoise(bUv * vec2(3., 1.))); gAo *= 1. - .35 * exp(-max(bUv.y, 0.) * 2.2); }
}

/** what an old blank side wall collects: a concrete foot, bricked-up windows, a painted band, a faded painted sign, vents, a meter box with its conduit, a drainpipe, damp under the parapet.
 *  p = metres from the lower left corner of this piece of wall, bCS = its size: everything is placed inside it, so nothing is ever cut off. Fades out where it would be smaller than a pixel. */
void bBlank() {
  vec2 S = bCS, p = bC * S; float px = max(bPx.x, bPx.y), near = 1. - smoothstep(.12, .3, px); if (near <= 0. || S.x < 4.6 || S.y < 3.4 || !(bLy <= 3 || bLy == 9)) return;
  float w = floor(S.x * 7.) + bSd * 3., h1 = bh1(w + 5.), h2 = bh1(w + 19.), h3 = bh1(w + 37.), h4 = bh1(w + 53.), h5 = bh1(w + 71.), low = step(bUv.y - p.y, 1.2), n1 = bnoise(bUv * vec2(1.3, 1.1) + bSd), n2 = bnoise(bUv * 5.3 + bSd * 1.7); bool brick = bLy <= 3; vec3 wall = gAlb;
  // damp under the parapet and patches of newer pointing
  float top = S.y - p.y; gAlb *= 1. - near * .3 * exp(-top * .8) * smoothstep(.25, .8, bnoise(vec2(bUv.x * 1.1 + bSd, 3.)) * .7 + n2 * .4); if (brick) gAlb *= 1. + near * .16 * smoothstep(.62, .7, bnoise(bUv * vec2(.42, .55) + bSd * 2.3));
  // bricked-up windows, one size to a wall, in rows
  if (brick && h1 < .62) { vec2 n = max(floor(S / vec2(3.1, 3.4)), vec2(1.)), cs = S / n, id = floor(p / cs), q = (fract(p / cs) - .5) * cs; q.y -= .1; float r = bh3(id, w); vec2 hs = vec2(.42 + .16 * h3, .68 + .2 * h4);
    if (r < .42 && id.y + .5 < n.y + .1 && cs.x > hs.x * 2. + .8) { float in1 = bbox(q, -hs, hs, px), rim = max(bline(abs(q.x) - hs.x, .012, px) * step(abs(q.y), hs.y), bline(q.y - hs.y, .02, px) * step(abs(q.x), hs.x)); float t = bh3(id, w + 9.); vec3 fill = wall * (t < .4 ? vec3(1.28, 1.2, 1.14) : t < .75 ? vec3(.74, .76, .8) : vec3(1.05, 1.16, 1.22)); fill *= 1. - .3 * exp(-(hs.y - q.y) * 7.) - .16 * exp(-(hs.x + q.x) * 9.); gAlb = mix(gAlb, fill, in1 * near);
      float lin1 = bbox(q, vec2(-hs.x - .12, hs.y), vec2(hs.x + .12, hs.y + .22), px); gAlb = mix(gAlb, wall * (1.12 - .5 * bcov(q.x / .078, clamp(px / .078, .01, 1.), 0., .14)), lin1 * near); float sill = bbox(q, vec2(-hs.x - .1, -hs.y - .13), vec2(hs.x + .1, -hs.y), px); gAlb = mix(gAlb, vec3(.4, .38, .34) * (.85 + .3 * n2), sill * near); gRough = mix(gRough, .85, sill * near); bNt = mix(bNt, vec3(0., 0., 1.), sill * near);
      float under = bbox(q, vec2(-hs.x - .08, -hs.y - .19), vec2(hs.x + .12, -hs.y - .13), px); gAlb *= 1. - near * (.45 * under + .5 * rim); gAlb *= 1. - near * .22 * step(abs(q.x), hs.x + .05) * step(q.y, -hs.y - .13) * exp((q.y + hs.y) * 1.4) * smoothstep(.3, .8, bnoise(vec2(q.x * 9., id.x))); } }
  // faded sign painted on the bricks long ago
  if (brick && h2 < .3 && S.x > 8. && S.y > 7.5) { vec2 hs = vec2(min(S.x * .3, 3.6), min(S.y * .16, 1.7)), q = p - vec2(S.x * (.4 + .2 * h3), S.y - hs.y - 1.3); float in1 = bbox(q, -hs, hs, px), wear = smoothstep(.3, .62, n1 * .55 + n2 * .45), l = dot(wall / max(bTint, vec3(.02)), vec3(.333)); vec3 g = h4 < .4 ? vec3(.52, .47, .36) : h4 < .7 ? vec3(.12, .2, .27) : vec3(.36, .13, .09), f = h4 < .4 ? vec3(.2, .1, .07) : vec3(.55, .5, .4);
    float ring = max(bline(abs(q.x) - hs.x + .22, .05, px) * step(abs(q.y), hs.y - .17), bline(abs(q.y) - hs.y + .22, .05, px) * step(abs(q.x), hs.x - .17)), bar = bbox(vec2(q.x, abs(q.y) - .5), vec2(-hs.x * .62, -.05), vec2(hs.x * .62, .05), px); gAlb = mix(gAlb, mix(g, f, max(ring, bar)) * l, in1 * near * (.25 + .5 * wear)); }
  // lower storey painted over, worn along its edge
  if (low > .5 && h3 < .34) { float H = 1.7 + 1.5 * h5, e = bstep(p.y, H + .03 * (n2 - .5), px); vec3 c = h4 < .3 ? vec3(.5, .48, .43) : h4 < .5 ? vec3(.16, .17, .18) : h4 < .65 ? vec3(.12, .2, .24) : h4 < .8 ? vec3(.42, .3, .16) : vec3(.3, .08, .07); float l = clamp(dot(wall / max(bTint, vec3(.02)), vec3(.333)), .6, 1.25); gAlb = mix(gAlb, c * l, e * near * (1. - .75 * smoothstep(.6, .78, n1 * .5 + n2 * .5))); gRough = mix(gRough, .6, e * near); }
  // foot of poured concrete
  if (low > .5) { float e = bstep(bUv.y, .42 + .3 * h5, px); gAlb = mix(gAlb, vec3(.3, .29, .27) * (.75 + .4 * n1 + .15 * n2), e * near * .95); gRough = mix(gRough, .92, e * near); bNt = mix(bNt, vec3(0., 0., 1.), e * near * .8); gAlb *= 1. - near * .35 * bline(bUv.y - (.42 + .3 * h5), .012, px); }
  // vents, each with the grease that runs from it
  { vec2 n = max(floor(S / vec2(4.3, 3.1)), vec2(1.)), cs = S / n, id = floor(p / cs), q = p - (id + vec2(.86, .3 + .3 * bh3(id, w + 2.))) * cs; float r = bh3(id, w + 23.); if (r < .24 && cs.x > 2.6) { vec2 hs = vec2(.17 + .1 * bh1(r * 991.), .15); float in1 = bbox(q, -hs, hs, px), sl = bcov((q.y + hs.y) / .06, clamp(px / .06, .01, 1.), 0., .5); gAlb *= 1. - near * .4 * step(abs(q.x), hs.x * .8) * step(q.y, -hs.y) * exp((q.y + hs.y) * 1.1) * (.4 + .6 * n2); gAlb *= 1. - near * .5 * bbox(q, vec2(-hs.x, -hs.y - .05), vec2(hs.x + .05, hs.y), px) * (1. - in1); gAlb = mix(gAlb, vec3(.36, .37, .37) * (.35 + .65 * sl), in1 * near); gRough = mix(gRough, .5, in1 * near); bNt = mix(bNt, vec3(0., .25, 1.), in1 * near); } }
  // meter box and conduit
  if (low > .5 && h4 < .5) { vec2 q = vec2(p.x - .9 - 1.4 * h2, bUv.y - 1.55); float in1 = bbox(q, vec2(-.16, -.26), vec2(.16, .26), px), dial = 1. - bstep(.085, length(q - vec2(0., .08)), px), run = bline(q.x, .022, px) * step(.26, q.y) * step(bUv.y, min(S.y - 1., 5.2)); gAlb *= 1. - near * .5 * max(bbox(q, vec2(-.16, -.31), vec2(.21, .26), px) * (1. - in1), bline(q.x - .04, .02, px) * step(.26, q.y) * step(bUv.y, min(S.y - 1., 5.2))); gAlb = mix(gAlb, vec3(.4, .41, .41), max(in1, run) * near); gAlb = mix(gAlb, vec3(.62, .66, .66), dial * near); gRough = mix(gRough, .45, max(in1, run) * near); bNt = mix(bNt, vec3(0., 0., 1.), max(in1, run) * near); }
  // drainpipe down one end
  if (h5 < .7) { float x = (h2 < .5 ? p.x - .34 : S.x - .34 - p.x), r = .052, in1 = bline(x, r, px), sh = bline(x - .09, .05, px), br = bcov(p.y / 2.3, clamp(px / 2.3, .001, 1.), 0., .025) * bline(x, .085, px); vec3 c = h3 < .4 ? vec3(.1, .09, .08) : h3 < .75 ? vec3(.42, .42, .4) : wall * .8; gAlb *= 1. - near * .42 * sh; gAlb = mix(gAlb, c, max(in1, br) * near); bNt = mix(bNt, vec3(clamp(x / r, -1., 1.) * .8 * (h2 < .5 ? 1. : -1.), 0., 1.), in1 * near); gRough = mix(gRough, .45, in1 * near); }
}

/** analytic average of a facade whose cells are too small to draw: same energy as the detailed branch, no noise */
float gFar;
void bFarWall(float lod) {
  vec2 c = bC, cs = bCS, fw = max(bFw, vec2(1e-4)); vec4 r = bWr; int K = bK; bool home = (bFl & F_HOME) != 0; bool curt = K == K_CURT || K == K_CONDO || K == K_LOBBY || K == K_BALC || K == K_OPEN; vec3 frame = bFC;
  bWall(bLy, bUv, bTint, 1.); bWallWeather(1.); vec3 wA = gAlb; float wR = gRough; bNt = mix(bNt, vec3(0, 0, 1), lod);
  float my = bcov(c.y, fw.y, r.y, r.w), mx = curt ? 1. - min(.35, 2. * (K == K_CURT ? bHw : .034) / cs.x) : bcov(c.x, fw.x, r.x, r.z); float dens = (bFl & F_SPARSE) != 0 ? .48 : 1.; vec3 tr = bGT; float f0 = bGF, gl = mx * my * dens; vec3 dark = tr * vec3(.085, .085, .08), al = dark;
  // residual cell-to-cell variation at the scale of a few pixels keeps towers from going flat
  vec2 g = exp2(max(vec2(0.), ceil(log2(max(fw * 1.5, vec2(1e-3)))))), id = floor(c / g); float nn = max(1., g.x * g.y), hv = bh3(id, bSd + g.x + g.y * 3.);
  if (home) al = mix(dark, vec3(.17, .165, .155), .12 + .18 * (hv - .5) / sqrt(nn)); else al = mix(dark, vec3(.15, .15, .145), .06 + .12 * (hv - .5) / sqrt(nn));
  vec3 rest = wA;
  if (K == K_CURT) { if ((bFl & F_GLASSSPAN) != 0) { rest = tr * .16 + bTint * .05; gl = mx; al = mix(rest, al, my); } rest = mix(frame, rest, .6); if ((bFl & F_GLASSSPAN) == 0) rest = wA; al = mix(frame, al, mx); gl *= mix(1., 1., mx); }
  else if (K == K_CONDO) { vec2 og = vec2(g.x, 0.); float op = g.x < 1.5 ? step(.8, bh2(vec2(floor(c.x), bSd + 40.))) : .2; al = mix(al, frame * .9, op); gl = my * mx * (1. - op); al = mix(frame, al, mx); rest = bTint * .82; }
  else if (K == K_BALC) { float gd = bcov(c.y, fw.y, r.y, min(r.y + 1.05 / cs.y, r.w)); bool clear = bh1(bSd + 77.) < .7; vec3 sl = vec3(.56, .55, .53); vec3 gc = clear ? vec3(.13, .155, .155) : mix(sl, vec3(.06), .35) * .8; vec3 op = mix(al, vec3(.17), .3) * .7; float o = max(0., my - gd); al = (gc * gd + op * o) / max(my, 1e-3); gl = my; f0 = (f0 * .35 * o + (clear ? .16 : .03) * gd) / max(my, 1e-3); rest = sl; mx = 1.; }
  else if (K == K_LOUVRE) { gl = 0.; rest = bTint * .5; } else if (K == K_PARK || K == K_OPEN) { al = vec3(.03); f0 = 0.; } else if (K == K_SHOP) { al = vec3(.09); rest = bTint * .8; }
  else if (K == K_LANCET || K == K_LEADED) { al = vec3(.03); f0 = .05; }
  float mask = K == K_CURT && (bFl & F_GLASSSPAN) != 0 ? 1. : K == K_LOUVRE ? 0. : curt ? my : gl; if (!curt && dens == 1. && (bFl & F_SILL) != 0) { float sb = bcov(c.y, fw.y, max(0., r.y - .04), r.y) + .5 * bcov(c.y, fw.y, r.w, min(1., r.w + .05)); rest = mix(rest, mix(vec3(.5, .47, .4), bTint, .12), sb * mx * .8); }
  gAlb = mix(rest, al, mask); gRough = mix(wR, .09, smoothstep(.08, .4, mask)); gGlass = min(1., mask * (f0 > 0. ? 1. : 0.)); gF0 = f0; gRefl = bGR; gMetal = 0.; gAo = K == K_BALC ? .82 : 1.; gShade = 1.;
  // night: expected light, plus noise that shrinks as cells merge
  vec2 wid = curt && home ? floor(vec2(c.x * .5, c.y)) : floor(c); float ratio = K == K_SHOP ? .9 : K == K_LOBBY ? 1. : home ? bHomeRatio() : bOfficeRatio(), sig = sqrt(ratio * (1. - ratio) / nn); float lit = nn < 1.5 ? step(1. - ratio, bh3(wid, bSd + 31.)) : ratio * mix(hv > .8 ? 1.6 + 9. * (hv - .8) * 2. : .15 + .25 * hv, 1., smoothstep(16., 256., nn)); vec3 lamp = home ? mix(vec3(1., .72, .44), bWarm(bh3(id, bSd + 9.)), 1. / sqrt(nn)) : mix(bLamp, vec3(.86, .94, 1.), .2); float e = K == K_PARK ? .05 : K == K_LOUVRE || K == K_OPEN || K == K_LANCET ? 0. : mode2(K); gEmit = lamp * lit * e * mask * (curt && K != K_LOBBY ? bcov(c.y, fw.y, r.y + .07, r.w - .1) / max(my, .05) * (K == K_CURT ? my : 1.) * (home ? bcov(c.x / 2., fw.x / 2., .06, .94) : 1.) : 1.) * mix(tr, vec3(.85), .7) * (nn < 1.5 ? .4 + .9 * pow(bh3(wid, bSd + 47.), 2.) * 1.3 : .8); gN = vec3(0.); bNt = normalize(bNt + vec3((vec2(hv, bh3(id, bSd + 77.)) - .5) * .04 / sqrt(nn) * gGlass, 0.));
}

/** everything on a vertical wall */
void bFacade() {
  vec3 vt = vec3(dot(bV, bT), dot(bV, bB), dot(bV, bNg)); vec2 c = bC, cs = bCS, fw = max(bFw, vec2(1e-4)); vec2 id = floor(c), f = c - id; vec4 r = bWr; int K = bK; float px = max(max(bPx.x, bPx.y), 1e-4); bool home = (bFl & F_HOME) != 0; vec3 frame = bFC;
  float lod = smoothstep(.22, .75, max(fw.x, fw.y)); gLodW = lod; float px2 = max(fw.x * cs.x, fw.y * cs.y);
  // ------- base wall
  if (K == K_SIDING) { bWall(bLy, bUv.yx * vec2(1., .5), bTint, .25); gAlb = mix(gAlb, bTint, .6); float p = .115, e = fract(bUv.y / p), w = clamp(bPx.y / p, 1e-3, 1.); float ln = bcov(bUv.y / p, w, 0., .12); gAlb *= 1. - .55 * ln; bNt.y += (1. - smoothstep(.15, .6, w)) * .22 * (e - .3); gRough = .55; gMetal = 0.; bWallWeather(1.); bNt = normalize(bNt); return; }
  if (K == K_CORR) { bWall(L_METAL, bUv, bTint, .4); float p = .28, w = clamp(bPx.x / p, 1e-3, 1.), a = 6.2832 * bUv.x / p, fd = 1. - smoothstep(.15, .6, w); bNt.x += sin(a) * .7 * fd; gAlb *= 1. - .2 * fd * smoothstep(.2, 1., -cos(a)); gRough = .45; gMetal *= .6; bWallWeather(1.); bNt = normalize(bNt); return; }
  float has = 1.; if ((bFl & F_SPARSE) != 0) has = step(.52, bh3(id, bSd + 5.)); bool curt = K == K_CURT || K == K_CONDO || K == K_LOBBY || K == K_BALC || K == K_OPEN; float depth = K == K_BALC ? 1.45 : K == K_SHOP ? .14 : K == K_CURT ? ((bFl & F_GLASSSPAN) != 0 ? .025 : .16) : K == K_CONDO ? .05 : K == K_LOBBY ? .12 : K == K_PARK || K == K_OPEN ? .3 : K == K_DOOR ? .14 : K == K_GARAGE ? .16 : K == K_LEADED || K == K_LANCET ? .24 : K == K_LOUVRE ? .05 : bLy == 9 || bLy > 15 ? .06 : bLy <= 3 ? .15 : .22;
  if (K == K_PLAIN) { bWall(bLy, bUv, bTint, 1.); bWallWeather(1.); bBlank(); bNt = normalize(bNt); return; }
  // ------- opening mask
  float mx, my; if (curt) { mx = 1.; my = bcov(c.y, fw.y, r.y, r.w); } else { mx = bcov(c.x, fw.x, r.x, r.z); my = bcov(c.y, fw.y, r.y, r.w); } float win = mx * my * has; vec2 ws = (r.zw - r.xy) * cs, p = (f - r.xy) * cs; if (curt) { ws.x = cs.x; p.x = f.x * cs.x; }
  if ((bFl & F_ARCH) != 0 && lod < .9 && !curt) { float sx = (p.x / ws.x - .5) * 2., rise = min(.16, ws.x * .16); float e = ws.y - rise * sx * sx - p.y; win *= mix(bstep(0., e, px), 1., lod); }
  if (K == K_LANCET && lod < .9) { float sx = abs(p.x / ws.x - .5) * ws.x, R = ws.x, ys = ws.y - ws.x * .87; float e = p.y < ys ? 1. : R - length(vec2(sx + ws.x * .5, p.y - ys)); win *= mix(bstep(0., e, px), 1., lod); }
  // ------- wall material around it
  bWall(bLy, bUv, bTint, 1.); bWallWeather(K == K_SHOP || K == K_LOBBY ? 0. : 1.); vec3 wA = gAlb; float wR = gRough, wM = gMetal, wO = gAo; vec3 wN = bNt; vec3 stone = bLy <= 3 ? mix(vec3(.5, .47, .4), bTint, .12) : wA;
  if (!curt && K != K_SHOP && K != K_GARAGE && lod < .95) { // streaks under sills, lintel + sill bands
    float in1 = bcov(c.x, fw.x, r.x - .03, r.z + .03) * has, dy = (r.y - f.y) * cs.y; if (dy > 0.) { float st = bnoise(vec2(bUv.x * 7., bSd)) * exp(-dy * 1.1) * in1; wA *= 1. - .3 * st * (1. - lod); wO *= 1. - .25 * exp(-dy * 9.) * in1 * (1. - lod); }
    if ((bFl & F_SILL) != 0) { float a = bbox(p, vec2(-.07, -.1), vec2(ws.x + .07, 0.), px) * has, b = bbox(p, vec2(-.1, ws.y), vec2(ws.x + .1, ws.y + .2), px) * has * step(.5, float(K != K_CASE)); if ((bFl & F_ARCH) != 0) { float sx = (p.x / ws.x - .5) * 2., rise = min(.16, ws.x * .16), y0 = ws.y - rise * sx * sx; b = bstep(y0, p.y, px) * bstep(p.y, y0 + .22, px) * bstep(-.02, p.x, px) * bstep(p.x, ws.x + .02, px) * has; vec3 br = wA * (.78 + .16 * step(.12, fract(bUv.x / .075))); wA = mix(wA, br, b * (1. - lod)); b = 0.; } float m = max(a, b) * (1. - lod); wA = mix(wA, stone * (.92 + .16 * bnoise(bUv * 9.)), m); wR = mix(wR, .85, m); wN = mix(wN, vec3(0, 0, 1), m * .7); } }
  gAlb = wA; gRough = wR; gMetal = wM; gAo = wO; bNt = wN;
  if (win < .004 && !curt) { bNt = normalize(bNt); return; }
  // ------- curtain-wall style cells: spandrel zone
  float hwm = K == K_CURT ? bHw : K == K_CONDO || K == K_BALC ? .03 : .04, pxl = max(px, .002); bool vision = win > .5;
  if (curt && K != K_BALC && K != K_OPEN) {
    float mull = min(f.x, 1. - f.x) * cs.x, ml = bcov(c.x + .5, fw.x, .5 - hwm / cs.x, .5 + hwm / cs.x);
    if (K == K_CONDO) { // slab edge + occasional opaque panels, operable sashes
      float col = bh2(vec2(id.x, bSd + 40.)); float op = step(.8, col); float slab = 1. - my; vec3 sl = bTint * .82 * (.9 + .2 * bnoise(bUv * .7)); if (!vision) { gAlb = sl; gRough = .8; gMetal = 0.; float dr = fract(bUv.y / cs.y) ; bNt = vec3(0, 0, 1); gAlb *= 1. - .25 * bnoise(vec2(bUv.x * 3., bUv.y * .05)); return; }
      if (op > .5) { gAlb = mix(frame, bTint, step(.93, col)) * .9; gRough = .4; gMetal = .1; bNt = vec3((bh3(id, 9.) - .5) * .01, 0., 1.); gAlb = mix(gAlb, frame * .8, ml); gAlb = mix(gAlb, sl, (1. - my)); return; } }
    else if (!vision && win < .5) { if ((bFl & F_GLASSSPAN) != 0) { vec3 g = bGT; gAlb = g * .16 + bTint * .05; gRough = .07; gMetal = 0.; gGlass = 1.; gF0 = bGF * .9; gRefl = bGR; gAo = 1.; vec2 tl = (vec2(bh3(id, bSd), bh3(id, bSd + 1.)) - .5) * .03; bNt = vec3(tl, 1.); bFrame(frame * .9, max(ml, bline((f.y - r.y) * cs.y, .035, pxl) * (1. - lod))); }
      else if (K == K_CURT) { float j = bcov(c.x + .5, fw.x, .5 - .008 / cs.x, .5 + .008 / cs.x); gAlb *= 1. - .5 * j; } bNt = normalize(bNt); return; } }
  // ------- parallax recess
  float dp = depth * (1. - smoothstep(depth * .5, depth * 2.5, px2)); vec2 k = vt.xy / max(-vt.z, .07); vec2 q = p + k * dp; vec3 sn = vec3(dot(uSunDir, bT), dot(uSunDir, bB), dot(uSunDir, bNg)); float hd = dp; vec3 rn = vec3(0, 0, 1); bool rev = false;
  vec2 lo = curt ? vec2(-1e4, 0.) : vec2(0.), hi = curt ? vec2(1e4, ws.y) : ws; if (dp > .003 && (q.x < lo.x || q.x > hi.x || q.y < lo.y || q.y > hi.y)) { vec2 s = vec2(k.x > 0. ? (hi.x - p.x) / k.x : (lo.x - p.x) / min(k.x, -1e-4), k.y > 0. ? (hi.y - p.y) / k.y : (lo.y - p.y) / min(k.y, -1e-4)); if (s.x < s.y) { hd = max(s.x, 0.); rn = vec3(-sign(k.x), 0., 0.); } else { hd = max(s.y, 0.); rn = vec3(0., -sign(k.y), 0.); } q = p + k * hd; rev = true; }
  if (sn.z > .01 && hd > .003) { vec2 e = q + sn.xy / sn.z * hd; vec2 m = min(e - lo, hi - e); gShade = smoothstep(-px - .01, px + .01, min(m.x, m.y)); gShade = mix(gShade, 1., lod * .6); gShade = mix(1., gShade, win); }
  if (K == K_PARK || K == K_OPEN || K == K_BALC) {
    if (rev) { gAlb = bTint * .8; gRough = .85; gAo = .55; bNt = vec3(0, 0, 1); gN = normalize(bT * rn.x + bB * rn.y + bNg * .02); if (K == K_BALC && rn.y < 0.) gAlb = vec3(.55); gAlb = mix(wA, gAlb, win); return; }
    if (K == K_BALC) { float gd = 1.05; vec3 slabc = vec3(.58, .57, .55); vec2 pc = vec2(fract(q.x / 1.9) * 1.9, q.y); vec3 rp = vec3(pc.x, q.y, 0.); float rid = bh3(vec2(floor((c.x + .5) / 3.), id.y), bSd) * 9973., lit = step(1. - bHomeRatio(), bh1(rid + 5.)); float bl = step(.6, bh1(rid + 17.)); bGlassAt(pc, vec2(1.9, 2.4), vec2(floor(q.x / 1.9) + id.x, id.y), vt, px, vec3(5., 2.6, 4.), rp + vec3(1.5, 0., 0.), rid, 0, lit, bWarm(bh1(rid + 9.)), bl, vec3(.6, .58, .54), lod); bFrame(frame, bline(min(pc.x, 1.9 - pc.x), .035, px)); gAo = .5; gShade *= .9; if (win < .5) { gAlb = slabc; gGlass = 0.; gEmit = vec3(0.); gRough = .8; bNt = vec3(0, 0, 1); gAo = 1.; gShade = 1.; } else if (p.y < gd) { bool gl = bh1(bSd + 77.) < .7; if (gl) { gAlb = mix(gAlb, vec3(.2, .24, .24), .35); gGlass = .6; gEmit *= .75; } else { float bar = mix(bcov(bUv.x / .11, clamp(px / .11, .01, 1.), 0., .18), .25, 0.); gAlb = mix(gAlb, vec3(.05), max(bar, bline(p.y - gd, .03, px))); gGlass *= 1. - bar; } } bNt = normalize(bNt); return; }
    // open decks: dark interior with ceiling lights
    vec3 d = normalize(vec3(vt.xy, max(-vt.z, .1))); vec4 rm = bRoom(vec3(q, 0.), d, vec3(cs.x * 3., cs.y - .3, 16.), bh2(vec2(id.y, bSd)) * 900., 1, K == K_PARK ? 1. : 0., px); vec3 ic = vec3(.32) * rm.rgb; gAlb = mix(wA, ic * .35 * rm.a, win); gEmit = K == K_PARK ? ic * vec3(1., .95, .85) * min(rm.a, 4.) * .1 * win : vec3(0.); gRough = .9; gMetal = 0.; if (K == K_OPEN && p.y < 1.1) { float ln = bline(p.y - 1.05, .02, px) + bline(p.y - .55, .02, px); gAlb = mix(gAlb, vec3(.6, .3, .05), min(1., ln)); } bNt = vec3(0, 0, 1); return; }
  if (rev) { vec3 rc = K == K_SHOP || K == K_LOBBY || K == K_CURT ? frame : (rn.y > .5 ? stone : bLy <= 3 ? wA * .9 : wA); gAlb = mix(wA, rc, win); gRough = .7; gMetal = 0.; gAo = mix(1., .5, win); bNt = vec3(0, 0, 1); gN = normalize(bT * rn.x + bB * rn.y + bNg * .05); return; }
  // ------- things standing in the opening
  vec2 e2 = min(q, ws - q); float edge = min(e2.x, e2.y);
  if (K == K_LOUVRE) { float s = .13, w = clamp(px / s, .01, 1.); float l = bcov(bUv.y / s, w, 0., .45), fd = 1. - smoothstep(.2, .7, w); gAlb = bTint * mix(.62, 1. - .75 * l, fd); bNt = vec3(0., fd * (fract(bUv.y / s) - .5) * .8, 1.); gRough = .5; gMetal = .3; gAlb = mix(gAlb, bTint * .8, bline(e2.x, .04, px)); gAlb = mix(wA, gAlb, win); bNt = normalize(bNt); return; }
  if (K == K_GARAGE) { vec3 gc = frame; float rows = 4., ry = q.y / ws.y * rows, cw = ws.x / max(1., floor(ws.x / .62 + .5)); vec2 g = vec2(fract(q.x / cw), fract(ry)); float jl = bline(min(g.y, 1. - g.y) * ws.y / rows, .008, px); float pn = bbox(vec2(g.x * cw, g.y * ws.y / rows), vec2(.08, .09), vec2(cw - .08, ws.y / rows - .09), px), pi = bbox(vec2(g.x * cw, g.y * ws.y / rows), vec2(.1, .11), vec2(cw - .1, ws.y / rows - .11), px); gAlb = gc * (.92 + .1 * bnoise(q * 2.)) * (1. - .55 * jl) * (1. - .22 * (pn - pi)); if (home && floor(ry) == 3. && bh1(bSd + 4.) > .45) gAlb = mix(gAlb, vec3(.03, .035, .04), pi); gRough = .5; gMetal = 0.; gAo = .85; gAlb *= 1. - .25 * exp(-q.y * 5.); gAlb = mix(wA, gAlb, win); bNt = vec3(0, 0, 1); return; }
  if (K == K_DOOR) { vec3 dc = bDoorC[min(bFrI, 8)]; int ty = bGlI & 3; float fr = .09, side = ws.x > 1.25 ? 0. : 0., trY = min(ws.y, 2.12); vec3 white = vec3(.72, .71, .67); gAlb = dc; gRough = .38; gMetal = 0.; gAo = .8; bNt = vec3(0, 0, 1); vec2 d = q - vec2(fr, 0.), ds = vec2(ws.x - 2. * fr, trY - fr); if (q.y > trY) { bGlassAt(q, ws, id, vt, px, vec3(2.5, 2.8, 4.), vec3(q.x + .7, q.y, 0.), bSd, 0, step(.35, bh1(bSd + 2.)), vec3(1., .72, .42), 0., vec3(0.), lod); bFrame(white, bline(edge, .06, px)); } else { float mid = abs(d.x - ds.x * .5); vec2 pq = vec2(d.x / ds.x, d.y / ds.y); float px1 = px; float pan = 0., glz = 0.; if (ty == 0) { glz = bbox(d, vec2(.16, 1.05), vec2(ds.x - .16, ds.y - .16), px); pan = bbox(d, vec2(.15, .2), vec2(ds.x - .15, .85), px) - bbox(d, vec2(.18, .23), vec2(ds.x - .18, .82), px); } else if (ty == 1) { glz = bbox(d, vec2(ds.x * .5 - .12, .9), vec2(ds.x * .5 + .12, ds.y - .2), px); } else { for (int i = 0; i < 3; i++) for (int j = 0; j < 2; j++) { vec2 a = vec2(.12 + float(j) * (ds.x * .5 - .06), .16 + float(i) * .64), b = a + vec2(ds.x * .5 - .18, .52); pan += bbox(d, a, b, px) - bbox(d, a + .03, b - .03, px); } } gAlb *= 1. - .5 * clamp(pan, 0., 1.); if (glz > .5) bGlassAt(q, ws, id, vt, px, vec3(2.5, 2.8, 4.), vec3(q.x + .7, q.y, 0.), bSd, 0, step(.4, bh1(bSd + 2.)), vec3(1., .72, .42), step(.5, bh1(bSd + 8.)), vec3(.6), lod); float kn = length(d - vec2(ds.x - .09, 1.0)); float km = bstep(kn, .035, px); gAlb = mix(gAlb, vec3(.5, .36, .14), km); gMetal = mix(gMetal, 1., km); gRough = mix(gRough, .3, km); bFrame(white, max(bstep(q.x, fr, px) + bstep(ws.x - fr, q.x, px), bstep(trY - .05, q.y, px) * bstep(q.y, trY + .05, px))); } gAlb = mix(wA, gAlb, win); gEmit *= win; gGlass *= step(.5, win); bNt = normalize(bNt); return; }
  // ------- glazing
  int mode = home ? 0 : 1; float cells = K == K_CURT ? 4. : K == K_CONDO ? 2. : K == K_LOBBY ? 6. : 1.; vec2 rcell = vec2(floor((c.x + floor(bSd * .1)) / cells), id.y); float rid = bh3(rcell, bSd) * 9973.; float rx = (c.x + floor(bSd * .1)) / cells; vec3 room = vec3(cells * cs.x, K == K_SHOP || K == K_LOBBY ? cs.y : min(cs.y, 3.4) - .25, home ? 4.2 : K == K_LOBBY ? 14. : K == K_SHOP ? 9. : 7.5), rp = vec3(fract(rx) * room.x + (q.x - p.x), clamp((f.y) * cs.y + (q.y - p.y), .02, room.y - .02), 0.);
  if (cells == 1.) rp.x = clamp(f.x * cs.x + (q.x - p.x), .02, room.x - .02);
  float lit, blind = 0.; vec3 lamp, blindC = vec3(.62, .6, .55); float hb = bh1(rid + 23.), nite = uNight;
  if (K == K_SHOP) { mode = 2; lit = mix(1., step(.12, bh1(rid + 5.)) * (bOpt.w > 23.3 || bOpt.w < 6. ? .45 : 1.), nite) * .62; lamp = mix(vec3(1., .86, .66), vec3(.95, .97, 1.), step(.55, hb)); }
  else if (K == K_LOBBY) { mode = 1; lit = .7; lamp = vec3(1., .82, .58); }
  else if (home) { float unit = bh3(rcell, bSd + 31.); lit = step(1. - bHomeRatio(), unit) * (.3 + 1.3 * pow(bh1(rid + 6.), 2.)); lamp = bWarm(bh1(rid + 9.)); if (bh1(rid + 41.) > .975) lamp = vec3(.3, .42, .9); float dr = K == K_CONDO ? .5 : .58; if (hb < dr * .45) { float h = .25 + bh1(rid + 3.) * .75; blind = bstep(ws.y * (1. - h), q.y, px); blindC = mix(vec3(.74, .72, .66), vec3(.45, .4, .34), step(.8, h)); blindC *= .9 + .1 * mix(sin(q.y * 125.), 0., smoothstep(.008, .03, px)); } else if (hb < dr) { float o = ws.x * (.12 + .2 * bh1(rid + 3.)); blind = max(bstep(q.x, o, px), bstep(ws.x - o, q.x, px)); blindC = mix(vec3(.7, .66, .6), vec3(.35, .22, .2) + .3 * bh1(rid + 8.), step(.6, bh1(rid + 4.))) * (.82 + .18 * sin(q.x * 38.) * (1. - smoothstep(.02, .08, px))); } }
  else { float fl = bh2(vec2(id.y, bSd + 13.)), ro = bh1(rid + 6.), R = bOfficeRatio(); lit = step(1. - R, mix(ro, fl, .55)) * (.45 + .5 * fl); lamp = mix(bLamp, vec3(.86, .94, 1.), step(.72, bh1(bSd * 3. + floor(fl * 5.)))); if (hb < .5) { float h = floor(bh3(id, bSd + 8.) * 4.) / 4. * step(.35, bh1(rid + 2.)); blind = bstep(ws.y * (1. - h), q.y, px) * step(.01, h); blindC = vec3(.66, .65, .62); } }
  vec2 pane = id; float fwid = .055, ln = 0.; vec2 pq = q, pw = ws;
  if (K == K_SASH || K == K_SIX) { float mid = ws.y * .5; pane.y = id.y * 2. + step(mid, q.y); pw.y = mid; pq.y = mod(q.y, mid); ln = bline(q.y - mid, .028, px); if (K == K_SIX) { vec2 g = vec2(ws.x / 3., mid / 2.); vec2 m = abs(fract(q / g + .5) - .5) * g; ln = max(ln, max(bline(m.x, .011, px), bline(m.y, .011, px))); } }
  else if (K == K_CASE) { float n = max(1., floor(ws.x / .85 + .5)), w = ws.x / n; pane.x = id.x * 8. + floor(q.x / w); pw.x = w; pq.x = mod(q.x, w); ln = bline(min(pq.x, w - pq.x), .035, px); if (bh1(bSd + 19.) > .5 && ws.y > 1.3) { ln = max(ln, bline(q.y - ws.y * .3, .03, px)); } }
  else if (K == K_SLIDE) { ln = max(bline(q.x - ws.x * .5, .03, px), bline(q.y - ws.y * .3, .03, px)); pane = vec2(id.x * 2. + step(ws.x * .5, q.x), id.y * 2. + step(ws.y * .3, q.y)); }
  else if (K == K_PICTURE) { float a = ws.x * .24; ln = max(bline(q.x - a, .035, px), bline(q.x - ws.x + a, .035, px)); pane.x = id.x * 3. + step(a, q.x) + step(ws.x - a, q.x); if (bh1(bSd + 23.) > .5) ln = max(ln, bline(q.y - ws.y * .74, .03, px)); }
  else if (K == K_CURT || K == K_LOBBY) { fwid = hwm; ln = K == K_LOBBY ? bline(q.y - min(2.6, ws.y * .6), .035, px) : 0.; }
  else if (K == K_CONDO) { fwid = hwm; float op = step(.55, bh2(vec2(id.x, bSd + 60.))); ln = op * max(bline(q.y - .95, .035, px), 0.); pane.y += step(.95, q.y) * op * .5; }
  else if (K == K_FACTORY) { vec2 g = vec2(ws.x / max(2., floor(ws.x / .42 + .5)), ws.y / max(2., floor(ws.y / .5 + .5))); vec2 m = abs(fract(q / g + .5) - .5) * g; float w = px / g.x; ln = mix(max(bline(m.x, .014, px), bline(m.y, .014, px)), .09, smoothstep(.4, 1., w)); pane = id * 16. + floor(q / g); pq = mod(q, g); pw = g; if (bh3(pane, bSd) > .93) { blind = 1.; blindC = vec3(.28, .33, .3); } }
  else if (K == K_LEADED) { float w = ws.x / 3.; float m = abs(fract(q.x / w + .5) - .5) * w; float st = max(bline(m, .07, px) * step(.1, q.x) * step(.1, ws.x - q.x), bline(q.y - ws.y * .66, .06, px)); vec2 d = vec2(q.x + q.y, q.x - q.y) / .19; vec2 g = abs(fract(d + .5) - .5) * .13; ln = mix(max(bline(g.x, .006, px), bline(g.y, .006, px)), .08, smoothstep(.03, .1, px)); pane = floor(d); bFrame(vec3(0), 0.); if (st > .5) { gAlb = stone; gRough = .85; gGlass = 0.; bNt = vec3(0, 0, 1); gAo = .8; return; } }
  else if (K == K_LANCET) { vec2 d = q / vec2(.3, .42); pane = floor(d); vec2 g = abs(fract(d + .5) - .5) * .3; ln = mix(max(bline(g.x, .01, px), bline(g.y, .01, px)), .1, smoothstep(.05, .15, px)); float a = bh3(pane, bSd), b = bh3(pane + 7., bSd); blind = 1.; blindC = mix(vec3(.05), mix(vec3(.12, .02, .02), mix(vec3(.02, .04, .13), vec3(.11, .08, .02), step(.6, b)), step(.35, a)), .8); lit = .2 * step(.5, bh1(bSd + 3.)); lamp = vec3(8., 6., 4.); fwid = .09; ln = max(ln, bline(q.x - ws.x * .5, .06, px)); }
  if (K == K_SHOP) { // bulkhead is below the rect; transom, door, posters
    float bw = ws.x, dw = 1.05, dx = bh1(bSd + 3.) < .5 ? bw * .5 - dw * .5 : (bh1(bSd + 4.) < .5 ? .15 : bw - dw - .15); bool door = q.x > dx && q.x < dx + dw; float trn = ws.y - .55; ln = max(ln, bline(q.y - trn, .035, px)); ln = max(ln, max(bline(q.x - dx, .045, px), bline(q.x - dx - dw, .045, px))); float seg = dx > bw - dx - dw ? dx : bw - dx - dw; if (!door && q.y < trn) { float n = max(1., floor(seg / 1.9 + .5)); ln = max(ln, bline(abs(fract(q.x / (seg / n)) - .5) * seg / n - seg / n * .5, .025, px) * step(dw, seg)); } if (door && q.y < trn) { ln = max(ln, bline(abs(q.x - dx - dw * .5) - dw * .5 + .09, .05, px)); ln = max(ln, bstep(q.y, .18, px)); ln = max(ln, bbox(q - vec2(dx, 0.), vec2(.12, .85), vec2(.17, 1.25), px)); } pane = vec2(id.x * 4. + (door ? 1. : q.x > dx ? 2. : 0.), step(trn, q.y)); rp.y = q.y + .35; }
  bGlassAt(pq, pw, pane, vt, px, room, rp, rid, mode, lit, lamp, blind, blindC, lod);
  if (curt && K != K_LOBBY) { float rw = cells * cs.x, a = fract(rx) * rw; gEmit *= bstep(home ? .16 : .05, a, px) * bstep(a, rw - (home ? .16 : .05), px) * bstep(.12, q.y, px) * bstep(q.y, ws.y - .28, px); }
  if (K == K_FACTORY) { gAlb *= .7 + .6 * bh3(pane, bSd + 2.); gRough = .05 + .3 * step(.8, bh3(pane, bSd + 4.)); }
  float fe = curt ? bcov(c.x + .5, fw.x, .5 - hwm / cs.x, .5 + hwm / cs.x) : bline(edge, fwid, px); if (curt) fe = max(fe, max(bline(p.y, .03, px), bline(ws.y - p.y, .03, px)) * (1. - lod)); float fm = max(fe, ln * (1. - .5 * lod)); if (K != K_CURT || lod < .99) bFrame(frame * (K == K_SHOP ? 1. : .9 + .15 * bh3(id, bSd)), clamp(fm, 0., 1.));
  if (!curt && depth > .06) { float ao = min(min(q.x, ws.x - q.x), ws.y - q.y); gAo = min(gAo, .55 + .45 * smoothstep(0., .22, ao)); } if ((bFl & F_UNDER) != 0) { gAo *= .55; }
  // partial coverage at the wall/opening boundary
  if (win < .996) { if (lod > .02 || win < .5) { float w = win; gAlb = mix(wA, gAlb, w); gRough = mix(wR, gRough, step(.5, w)); gEmit *= w; gAo = mix(wO, gAo, w); gGlass *= w; bNt = mix(wN, bNt, w); if (curt && K == K_CONDO) { gAlb = mix(bTint * .8, gAlb, w); } } }
  bNt = normalize(bNt);
}

/** roofs and small objects */
void bOther() {
  float px = max(max(bPx.x, bPx.y), 1e-4); int K = bK;
  if (K >= K_GRAVEL && K <= K_MEMB) { bWall(bLy, bUv, bTint, K == K_MEMB ? .25 : 1.); float n = bfbm(bUv * .09 + bSd), s = bfbm(bUv * .4 + bSd * 2.); gAlb *= .72 + .5 * n; gAlb = mix(gAlb, gAlb * vec3(.7, .72, .7), smoothstep(.55, .75, s)); if (K == K_MEMB) { float w = clamp(px / 2.1, .001, 1.); gAlb *= 1. - .25 * bcov(bUv.x / 2.1 + .5, w, .49, .51) * (1. - smoothstep(.05, .2, px)); gRough = .6; gMetal = 0.; } if (K == K_TAR) { float pt = step(.83, bh2(floor(bUv / 3.7) + bSd)); vec2 e = abs(fract(bUv / 3.7) - .5); gAlb *= 1. - .3 * pt * step(max(e.x, e.y), .33); } gMetal = 0.;
    float pd = smoothstep(.56, .68, bfbm(bUv * .16 + bSd * 3. + 50.)) * smoothstep(.15, .7, uWet); gAlb *= 1. - .55 * max(pd, uWet * .35); if (pd > .01) { gRough = mix(gRough, .04, pd); bNt = mix(bNt, vec3(0, 0, 1), pd); } gAlb *= 1. - .12 * (1. - smoothstep(.0, .25, uWet)) * smoothstep(.6, .63, bfbm(bUv * .16 + bSd * 3. + 50.)); }
  else if (K == K_GREEN) { bWall(bLy, bUv, bTint, 1.); float n = bfbm(bUv * .7 + bSd), m = bfbm(bUv * .13); gAlb = mix(gAlb, bTint * vec3(1.5, .75, .5), smoothstep(.5, .7, n) * .6) * (.6 + .7 * m); vec2 g = fract(bUv / vec2(6., 9.)); gAlb = mix(gAlb, vec3(.32), max(bline(g.x * 6. - .3, .3, px), 0.)); gRough = 1.; gMetal = 0.; }
  else if (K == K_SHINGLE) { bWall(bLy, bUv, bTint, 1.); gMetal = 0.; float n = bfbm(bUv * vec2(.5, .2) + bSd); gAlb *= .78 + .4 * n; float s = bnoise(vec2(bUv.x * 2.3 + bSd, bUv.y * .12)); gAlb *= 1. - .22 * smoothstep(.6, .9, s); gRough = max(gRough, .8); }
  else if (K == K_SEAM) { bWall(bLy, bUv, bTint, .3); float p = .45, w = clamp(px / p, .001, 1.), m = abs(fract(bUv.x / p) - .5) * p; float ln = mix(bline(m, .015, px), .07, smoothstep(.3, 1., w)); gAlb *= .85 + .3 * bfbm(bUv * vec2(.8, .1) + bSd); gAlb *= 1. + .25 * ln; bNt.x += (1. - smoothstep(.2, .7, w)) * bline(m - .02, .012, px) * .8 * sign(fract(bUv.x / p) - .5); gRough = .45; gMetal *= .5; }
  else if (K == K_SOLAR) { vec2 g = fract(bC * vec2(1., 1.)), q = g * bCS; float ln = max(bline(min(q.x, bCS.x - q.x), .018, px), bline(min(q.y, bCS.y - q.y), .018, px)); vec2 h = abs(fract(q / .16 + .5) - .5) * .16; float gd = max(bline(h.x, .002, px), bline(h.y, .002, px)); gAlb = mix(bTint * .5, vec3(.4), max(ln, gd * .35)); gRough = .12; gGlass = 0.; gMetal = 0.; bNt = vec3(0, 0, 1); }
  else if (K == K_UNIT) { gAlb = bTint * (.85 + .25 * bfbm(bUv * 1.3 + bSd)); gRough = .5; gMetal = .1; bNt = vec3(0, 0, 1); vec2 g = bC; vec2 m = bCS; vec2 q = g * m; float gr = bbox(q, vec2(m.x * .08, m.y * .15), vec2(m.x * (bSd > 120. ? .92 : .5), m.y * .85), px); float s = .05, w = clamp(px / s, .01, 1.); gAlb = mix(gAlb, vec3(.05) + .25 * bTint * bcov(q.y / s, w, 0., .5), gr); gAlb *= 1. - .3 * smoothstep(.4, .8, bnoise(vec2(bUv.x * 5., bUv.y * .8 + bSd))) ; }
  else if (K == K_FAN) { gAlb = bTint; gRough = .5; gMetal = .1; vec2 q = (bC - vec2(bCS.x > 2.4 ? (bC.x < .5 ? .27 : .73) : .5, .5)) * bCS; float R = min(bCS.y, bCS.x > 2.4 ? bCS.x * .5 : bCS.x) * .4, d = length(q); float a = atan(q.y, q.x); float ring = abs(fract(d / .06) - .5) * .06; vec3 in1 = mix(vec3(.02), vec3(.1), step(.5, fract(a * .955 + bSd))) ; in1 = mix(in1, vec3(.25), bline(ring, .006, px)); gAlb = mix(gAlb, in1, bstep(d, R, px)); bNt = vec3(0, 0, 1); }
  else if (K == K_REDLAMP) { gAlb = vec3(.4, .02, .01); gEmit = vec3(1., .06, .02) * 14. * (.35 + .65 * smoothstep(-.2, .5, sin(uTime * 3.1 + bSd))) * smoothstep(.1, .5, uNight) + vec3(.2, .01, 0.); gRough = .4; gMetal = 0.; bNt = vec3(0, 0, 1); }
  else if (K == K_LAMP) { gAlb = vec3(.8, .75, .6); gEmit = vec3(1., .72, .4) * 5. * smoothstep(.2, .5, uNight); gRough = .4; gMetal = 0.; bNt = vec3(0, 0, 1); }
  else if (K == K_SOFFIT) { gAlb = bTint * (.85 + .15 * step(.06, fract(bUv.x / .12))); gRough = .8; gMetal = 0.; gAo = .75; bNt = vec3(0, 0, 1); }
  else { bWall(bLy, bUv, bTint, .5); gAlb = mix(gAlb, bTint, bLy >= 16 ? .75 : .2); if (bLy >= 16) { gRough = .6; } gAlb *= .9 + .2 * bnoise(bUv * 3.); gMetal *= .5; }
  bNt = normalize(bNt);
}
void bSurface() {
  gEmit = vec3(0.); gGlass = 0.; gF0 = .04; gRefl = vec3(1.); gShade = 1.; gAo = 1.; gMetal = 0.; gRough = .8; gLodW = 0.; gN = vec3(0.); bNt = vec3(0, 0, 1);
  bT = abs(bNg.y) > .999 ? vec3(1, 0, 0) : normalize(vec3(bNg.z, 0., -bNg.x)); bB = cross(bNg, bT); bV = normalize(bP - cameraPosition);
  if (bK < 30 && bK != K_TRIM) {
    float far = bK == K_PLAIN || bK == K_SIDING || bK == K_CORR || bK == K_DOOR || bK == K_GARAGE ? 0. : smoothstep(.16, .42, max(bFw.x, bFw.y));
    if (far > .999) bFarWall(1.);
    else { bFacade(); if (far > .001) { if (dot(gN, gN) < .1) gN = normalize(bT * bNt.x + bB * bNt.y + bNg * bNt.z); vec3 a0 = gAlb, e0 = gEmit, n0 = gN; float r0 = gRough, m0 = gMetal, o0 = gAo, g0 = gGlass, f0 = gF0, s0 = gShade; gEmit = vec3(0.); gGlass = 0.; bFarWall(far); vec3 fN = normalize(bT * bNt.x + bB * bNt.y + bNg * bNt.z); gAlb = mix(a0, gAlb, far); gEmit = mix(e0, gEmit, far); gRough = mix(r0, gRough, far); gMetal = mix(m0, gMetal, far); gAo = mix(o0, gAo, far); float gg = mix(g0, gGlass, far); gF0 = gg > 1e-3 ? mix(g0 * f0, gGlass * gF0, far) / gg : gF0; gGlass = gg; gShade = mix(s0, gShade, far); gN = normalize(mix(n0, fN, far)); } } } else bOther();
  if (dot(gN, gN) < .1) gN = normalize(bT * bNt.x + bB * bNt.y + bNg * bNt.z);
  gEmit *= (bK == K_REDLAMP || bK == K_LAMP ? 1. : 2.7) * bOpt.z * mix(.012, 1., smoothstep(0., .75, uNight));
}
`;

/** injects the surface into a MeshStandardMaterial program. setup = GLSL that fills the b* inputs */
export function patchFragment(s, pars, setup, after = '') {
  s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${PARS.replaceAll('L_METAL', '10')}\n${pars}\n${SURFACE.replaceAll('L_METAL', '10')}`)
    .replace('#include <lights_physical_pars_fragment>', `#include <lights_physical_pars_fragment>
void bRE_Direct(const in IncidentLight dl, const in vec3 gp, const in vec3 gn, const in vec3 gv, const in vec3 gc, const in PhysicalMaterial m, inout ReflectedLight rl) { IncidentLight l = dl; l.color *= mix(gShade, 1., uNight); RE_Direct_Physical(l, gp, gn, gv, gc, m, rl); }
#undef RE_Direct
#define RE_Direct bRE_Direct`)
    .replace('#include <map_fragment>', `#include <map_fragment>\n${setup}\nbSurface(); ${after} diffuseColor.rgb = gAlb;`)
    .replace('#include <roughnessmap_fragment>', '#define roughness gRough\n#include <roughnessmap_fragment>\n#undef roughness')
    .replace('#include <metalnessmap_fragment>', '#define metalness gMetal\n#include <metalnessmap_fragment>\n#undef metalness')
    .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize((viewMatrix * vec4(gN, 0.)).xyz);')
    .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += gEmit;')
    .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nif (gGlass > .01) { material.specularColorBlended = mix(material.specularColorBlended, gF0 * gRefl, gGlass); material.specularF90 = 1.; }')
    .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
float bCan = bOwnAo > .5 ? bCanyon(bP + bNg * 1.5, bNg) : 1.; irradiance *= bCan;
{ vec3 rd = reflect(bV, gN); 
#ifndef USE_ENVMAP
  radiance += bSky(rd);
#else
  if (gGlass > .02 && bCityO.w > .5) radiance = mix(radiance, getIBLRadiance(geometryViewDir, normal, material.roughness), gGlass);   // the march below knows what is really out there
#endif
  if (rd.y < -.02 || gGlass < .02) radiance *= mix(.35, 1., smoothstep(-.25, .1, rd.y)) * mix(1., bCan, .8);
  if (gGlass > .02 && bOpt.y > .5) { float yg = bP.y - bUv.y; vec4 h = bTrace(bP, rd, yg); if (h.a > .5) { vec3 sunC = vec3(0.);
#if NUM_DIR_LIGHTS > 0
    sunC = directionalLights[0].color;
#endif
#if NUM_SUN_LIGHTS > 0
    sunC = sunLights[0].color;
#endif
    vec3 L = h.rgb * RECIPROCAL_PI * (irradiance / max(bCan, .2) * (h.a > 1.5 ? .5 : .8) + sunC * max(dot(bHitN, uSunDir), 0.) * (h.a > 1.5 ? .35 : .8)); L += vec3(1., .8, .55) * bHitE * bOpt.z * .5 * smoothstep(0., .75, uNight); if (h.a > 1.5) L += vec3(1., .75, .45) * .03 * uNight * bOpt.z; radiance = mix(radiance, L, gGlass); } } }`)
    .replace('#include <aomap_fragment>', '#include <aomap_fragment>\nreflectedLight.indirectDiffuse *= gAo; reflectedLight.indirectSpecular *= mix(gAo, 1., gGlass); reflectedLight.directDiffuse *= mix(1., gAo, .3);');
}
